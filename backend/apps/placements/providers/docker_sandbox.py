from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
import threading
import time
import uuid
from pathlib import Path
from typing import Any

from django.conf import settings

from apps.placements.providers.base import BaseCodeExecutionProvider, CodeExecutionResult

_LANGUAGE_CONFIG: dict[str, dict[str, Any]] = {
    "c": {
        "filename": "main.c",
        "compile": ["gcc", "-O2", "-std=c11", "/work/main.c", "-o", "/out/a.out"],
        "run": ["/out/a.out"],
    },
    "cpp": {
        "filename": "main.cpp",
        "compile": ["g++", "-O2", "-std=c++17", "/work/main.cpp", "-o", "/out/a.out"],
        "run": ["/out/a.out"],
    },
    "java": {
        "filename": "Main.java",
        "compile": ["javac", "-d", "/out", "/work/Main.java"],
        "run": ["java", "-Xmx128m", "-cp", "/out", "Main"],
    },
    "python": {
        "filename": "main.py",
        "compile": None,
        "run": ["python3", "-I", "/work/main.py"],
    },
    "javascript": {
        "filename": "main.js",
        "compile": None,
        "run": ["node", "/work/main.js"],
    },
}

_SEMAPHORE_LOCK = threading.Lock()
_CONCURRENCY_SEMAPHORE: threading.BoundedSemaphore | None = None
_CONCURRENCY_LIMIT: int = 0
_MAX_OUTPUT_BYTES = 8192
_MAX_DIAGNOSTIC_BYTES = 2048


def _get_concurrency_semaphore() -> threading.BoundedSemaphore:
    global _CONCURRENCY_SEMAPHORE, _CONCURRENCY_LIMIT
    configured = max(1, int(getattr(settings, "CODE_RUNNER_MAX_CONCURRENCY", 2)))
    with _SEMAPHORE_LOCK:
        if _CONCURRENCY_SEMAPHORE is None or _CONCURRENCY_LIMIT != configured:
            _CONCURRENCY_SEMAPHORE = threading.BoundedSemaphore(configured)
            _CONCURRENCY_LIMIT = configured
        return _CONCURRENCY_SEMAPHORE


def _normalize_output(raw: str) -> str:
    return "\n".join(line.rstrip() for line in raw.replace("\r\n", "\n").strip().splitlines())


def _is_oom_error(exit_code: int, stderr_text: str) -> bool:
    if exit_code == 137:
        return True
    lower = (stderr_text or "").lower()
    return any(
        marker in lower
        for marker in (
            "outofmemoryerror",
            "memoryerror",
            "std::bad_alloc",
            "javascript heap out of memory",
            "cannot allocate memory",
            "fatal error: out of memory",
        )
    )


def _force_remove_container(docker_bin: str, container_name: str) -> None:
    try:
        subprocess.run(
            [docker_bin, "rm", "-f", container_name],
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
    except Exception:
        pass


class DockerCodeExecutionProvider(BaseCodeExecutionProvider):
    """Execute candidate code inside an isolated Docker container with strict resource caps."""

    provider_name = "docker_sandbox"

    def __init__(self) -> None:
        self.enabled = bool(getattr(settings, "CODE_RUNNER_ENABLED", False))
        self.image = str(getattr(settings, "CODE_RUNNER_IMAGE", "interviewx-code-runner:latest"))

    def is_available(self) -> tuple[bool, str]:
        docker_bin = shutil.which("docker")
        if not docker_bin:
            return (
                False,
                "Isolated Docker code execution is unavailable because Docker Engine/Desktop "
                "(`docker`) is not installed on this host. Host-process code execution is disabled "
                "for security; solutions are saved cleanly without simulated test results.",
            )
        if not self.enabled:
            return (
                False,
                "Isolated Docker code execution is disabled (CODE_RUNNER_ENABLED=false). "
                "Solutions are saved cleanly without simulated test execution.",
            )
        try:
            info = subprocess.run(
                [docker_bin, "image", "inspect", self.image],
                capture_output=True,
                text=True,
                timeout=5,
                check=False,
            )
            if info.returncode != 0:
                return (
                    False,
                    f"Docker sandbox image '{self.image}' is not built/available locally "
                    "(build with: docker build -f deploy/code-runner.Dockerfile -t "
                    f"{self.image} .).",
                )
        except Exception as exc:
            return (
                False,
                f"Docker daemon check failed ({type(exc).__name__}); sandboxed execution is unavailable.",
            )
        return True, f"Isolated Docker sandbox ({self.image}) ready."

    def _docker_exec(
        self,
        *,
        docker_bin: str,
        work_dir: Path,
        out_dir: Path | None,
        out_readonly: bool,
        cmd: list[str],
        stdin_data: str = "",
        timeout_sec: float = 4.0,
        memory_mb: int = 256,
    ) -> tuple[int, str, str, float, bool]:
        mem_cap = max(128, min(512, int(memory_mb)))
        container_name = f"ivx-run-{uuid.uuid4().hex[:16]}"
        docker_cmd = [
            docker_bin,
            "run",
            "--name",
            container_name,
            "--rm",
            "-i",
            "--network=none",
            "--read-only",
            "--tmpfs",
            "/tmp:rw,noexec,nosuid,size=32m",
            "--user",
            "65534:65534",
            "--cpus",
            "1",
            "--memory",
            f"{mem_cap}m",
            "--memory-swap",
            f"{mem_cap}m",
            "--pids-limit",
            "64",
            "--cap-drop",
            "ALL",
            "--security-opt",
            "no-new-privileges:true",
            "-v",
            f"{str(work_dir)}:/work:ro",
        ]
        if out_dir is not None:
            mode = "ro" if out_readonly else "rw"
            docker_cmd.extend(["-v", f"{str(out_dir)}:/out:{mode}"])
        docker_cmd.extend([self.image, *cmd])

        started = time.perf_counter()
        timed_out = False
        try:
            proc = subprocess.run(
                docker_cmd,
                input=stdin_data,
                capture_output=True,
                text=True,
                timeout=timeout_sec,
                check=False,
            )
            elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
            raw_out = proc.stdout or ""
            raw_err = proc.stderr or ""
            out_clipped = raw_out[:_MAX_OUTPUT_BYTES]
            if len(raw_out) > _MAX_OUTPUT_BYTES:
                out_clipped = f"{out_clipped}\n[Output truncated at {_MAX_OUTPUT_BYTES} bytes limit]"
            err_clipped = raw_err[:_MAX_OUTPUT_BYTES]
            return proc.returncode, out_clipped, err_clipped, elapsed_ms, False
        except subprocess.TimeoutExpired:
            elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
            timed_out = True
            _force_remove_container(docker_bin, container_name)
            return -1, "", f"Execution exceeded {timeout_sec:.1f}s timeout.", elapsed_ms, timed_out

    def _compile_if_needed(
        self,
        *,
        docker_bin: str,
        cfg: dict[str, Any],
        work_dir: Path,
        out_dir: Path,
        memory_mb: int,
    ) -> CodeExecutionResult | None:
        if cfg["compile"] is None:
            return None
        c_code, c_out, c_err, c_ms, c_timeout = self._docker_exec(
            docker_bin=docker_bin,
            work_dir=work_dir,
            out_dir=out_dir,
            out_readonly=False,
            cmd=list(cfg["compile"]),
            stdin_data="",
            timeout_sec=10.0,
            memory_mb=max(256, memory_mb),
        )
        if c_timeout:
            return CodeExecutionResult(
                available=True,
                status="time_limit_exceeded",
                message="Compilation timed out in isolated sandbox.",
                compile_error=c_err[:_MAX_DIAGNOSTIC_BYTES],
                test_results=[],
                time_ms=c_ms,
            )
        if c_code != 0:
            compile_diag = (c_err or c_out or "Compilation failed.").strip()[:_MAX_DIAGNOSTIC_BYTES]
            return CodeExecutionResult(
                available=True,
                status="compilation_error",
                message="Compilation failed in isolated sandbox.",
                compile_error=compile_diag,
                test_results=[],
                time_ms=c_ms,
            )
        return None

    def run_custom_input(
        self,
        *,
        language: str,
        source_code: str,
        stdin_data: str = "",
        time_limit_ms: int = 2000,
        memory_limit_mb: int = 256,
    ) -> CodeExecutionResult:
        """Execute candidate code against arbitrary stdin in an isolated container."""
        ok, reason = self.is_available()
        if not ok:
            return CodeExecutionResult(
                available=False,
                status="execution_unavailable",
                message=reason,
                test_results=[],
            )
        lang_key = language.strip().lower()
        cfg = _LANGUAGE_CONFIG.get(lang_key)
        if cfg is None:
            return CodeExecutionResult(
                available=True,
                status="sandbox_error",
                message=f"Unsupported execution language '{language}'. Supported: C, C++, Java, Python, JavaScript.",
                test_results=[],
            )

        sem = _get_concurrency_semaphore()
        queue_timeout = max(1.0, float(getattr(settings, "CODE_RUNNER_QUEUE_TIMEOUT_SECONDS", 15.0)))
        if not sem.acquire(timeout=queue_timeout):
            return CodeExecutionResult(
                available=True,
                status="sandbox_error",
                message="Code execution runner is currently busy. Please try again in a few seconds.",
                test_results=[],
            )

        try:
            docker_bin = shutil.which("docker") or "docker"
            timeout_sec = max(1.0, min(10.0, float(time_limit_ms) / 1000.0 + 1.5))
            with tempfile.TemporaryDirectory(prefix="ivx_code_") as tmp_path:
                base_dir = Path(tmp_path)
                src_dir = base_dir / "src"
                out_dir = base_dir / "out"
                src_dir.mkdir(parents=True, exist_ok=True)
                out_dir.mkdir(parents=True, exist_ok=True)
                try:
                    os.chmod(out_dir, 0o777)
                except OSError:
                    pass
                (src_dir / cfg["filename"]).write_text(source_code, encoding="utf-8")

                compile_err = self._compile_if_needed(
                    docker_bin=docker_bin,
                    cfg=cfg,
                    work_dir=src_dir,
                    out_dir=out_dir,
                    memory_mb=memory_limit_mb,
                )
                if compile_err is not None:
                    return compile_err

                code, out, err, elapsed_ms, timed_out = self._docker_exec(
                    docker_bin=docker_bin,
                    work_dir=src_dir,
                    out_dir=out_dir if cfg["compile"] is not None else None,
                    out_readonly=True,
                    cmd=list(cfg["run"]),
                    stdin_data=stdin_data,
                    timeout_sec=timeout_sec,
                    memory_mb=memory_limit_mb,
                )

            output_truncated = f"[Output truncated at {_MAX_OUTPUT_BYTES} bytes limit]" in out
            if timed_out:
                status = "time_limit_exceeded"
                msg = f"Time Limit Exceeded ({timeout_sec:.1f}s)."
            elif _is_oom_error(code, err):
                status = "memory_limit_exceeded"
                msg = f"Memory Limit Exceeded ({max(128, min(512, int(memory_limit_mb)))} MB)."
            elif output_truncated:
                status = "runtime_error"
                msg = f"Excessive output: stdout exceeded {_MAX_OUTPUT_BYTES} byte limit."
            elif code != 0:
                status = "runtime_error"
                msg = f"Runtime Error (exit code {code})."
            else:
                status = "accepted"
                msg = "Executed successfully with custom input in isolated Docker sandbox."

            return CodeExecutionResult(
                available=True,
                status=status,
                message=msg,
                time_ms=elapsed_ms,
                test_results=[
                    {
                        "test_case": 1,
                        "is_custom": True,
                        "is_hidden": False,
                        "passed": status == "accepted",
                        "timed_out": timed_out,
                        "exit_code": code,
                        "time_ms": elapsed_ms,
                        "input": stdin_data,
                        "actual_output": _normalize_output(out) if not output_truncated else out,
                        "error": err.strip()[:1000] if err else "",
                    }
                ],
            )
        finally:
            sem.release()

    def execute_submission(
        self,
        *,
        language: str,
        source_code: str,
        test_cases: list[dict[str, Any]],
        time_limit_ms: int = 2000,
        memory_limit_mb: int = 256,
    ) -> CodeExecutionResult:
        ok, reason = self.is_available()
        if not ok:
            return CodeExecutionResult(
                available=False,
                status="execution_unavailable",
                message=reason,
                test_results=[],
            )

        lang_key = language.strip().lower()
        cfg = _LANGUAGE_CONFIG.get(lang_key)
        if cfg is None:
            return CodeExecutionResult(
                available=True,
                status="sandbox_error",
                message=f"Unsupported execution language '{language}'. Supported: C, C++, Java, Python, JavaScript.",
                test_results=[],
            )

        sem = _get_concurrency_semaphore()
        queue_timeout = max(1.0, float(getattr(settings, "CODE_RUNNER_QUEUE_TIMEOUT_SECONDS", 15.0)))
        if not sem.acquire(timeout=queue_timeout):
            return CodeExecutionResult(
                available=True,
                status="sandbox_error",
                message="Code execution runner is currently busy. Please try again in a few seconds.",
                test_results=[],
            )

        try:
            docker_bin = shutil.which("docker") or "docker"
            timeout_sec = max(1.0, min(10.0, float(time_limit_ms) / 1000.0 + 1.5))
            results: list[dict[str, Any]] = []
            max_time_ms = 0.0
            overall_verdict = "accepted"

            with tempfile.TemporaryDirectory(prefix="ivx_code_") as tmp_path:
                base_dir = Path(tmp_path)
                src_dir = base_dir / "src"
                out_dir = base_dir / "out"
                src_dir.mkdir(parents=True, exist_ok=True)
                out_dir.mkdir(parents=True, exist_ok=True)
                try:
                    os.chmod(out_dir, 0o777)
                except OSError:
                    pass
                (src_dir / cfg["filename"]).write_text(source_code, encoding="utf-8")

                # Compile once per submission for compiled languages
                if test_cases:
                    compile_err = self._compile_if_needed(
                        docker_bin=docker_bin,
                        cfg=cfg,
                        work_dir=src_dir,
                        out_dir=out_dir,
                        memory_mb=memory_limit_mb,
                    )
                    if compile_err is not None:
                        return compile_err

                for idx, tc in enumerate(test_cases, start=1):
                    is_hidden = bool(tc.get("is_hidden", False))
                    raw_input = str(tc.get("stdin", tc.get("input", "")))
                    expected = _normalize_output(str(tc.get("expected_output", "")))

                    code, out, err, elapsed_ms, timed_out = self._docker_exec(
                        docker_bin=docker_bin,
                        work_dir=src_dir,
                        out_dir=out_dir if cfg["compile"] is not None else None,
                        out_readonly=True,
                        cmd=list(cfg["run"]),
                        stdin_data=raw_input,
                        timeout_sec=timeout_sec,
                        memory_mb=memory_limit_mb,
                    )

                    max_time_ms = max(max_time_ms, elapsed_ms)
                    output_truncated = f"[Output truncated at {_MAX_OUTPUT_BYTES} bytes limit]" in out
                    oom_hit = (not timed_out) and _is_oom_error(code, err)
                    actual = _normalize_output(out)
                    passed = (
                        (not timed_out)
                        and (not oom_hit)
                        and (not output_truncated)
                        and code == 0
                        and actual == expected
                    )
                    if not passed and overall_verdict == "accepted":
                        if timed_out:
                            overall_verdict = "time_limit_exceeded"
                        elif oom_hit:
                            overall_verdict = "memory_limit_exceeded"
                        elif output_truncated or code != 0:
                            overall_verdict = "runtime_error"
                        else:
                            overall_verdict = "wrong_answer"

                    err_text = err.strip()[:1000] if err else ""
                    if oom_hit and not err_text:
                        err_text = f"Memory Limit Exceeded ({max(128, min(512, int(memory_limit_mb)))} MB)."
                    elif output_truncated and not err_text:
                        err_text = f"Excessive output: stdout exceeded {_MAX_OUTPUT_BYTES} byte limit."

                    results.append(
                        {
                            "test_case": idx,
                            "is_hidden": is_hidden,
                            "passed": passed,
                            "timed_out": timed_out,
                            "exit_code": code,
                            "time_ms": elapsed_ms,
                            "input": "[Hidden test case]" if is_hidden else raw_input,
                            "expected_output": "[Hidden]" if is_hidden else expected,
                            "actual_output": (
                                "[Hidden output mismatch]"
                                if (is_hidden and not passed)
                                else ("[Hidden passed]" if is_hidden else actual)
                            ),
                            "error": "[Hidden runtime error]" if (is_hidden and err_text) else err_text,
                        }
                    )

            passed_count = sum(1 for r in results if r["passed"])
            verdict_labels = {
                "accepted": "Accepted",
                "wrong_answer": "Wrong Answer",
                "time_limit_exceeded": "Time Limit Exceeded",
                "memory_limit_exceeded": "Memory Limit Exceeded",
                "runtime_error": "Runtime Error",
            }
            label = verdict_labels.get(overall_verdict, overall_verdict)
            if not results:
                return CodeExecutionResult(
                    available=True,
                    status="sandbox_error",
                    message="No test cases configured for this coding question.",
                    test_results=[],
                )
            return CodeExecutionResult(
                available=True,
                status=overall_verdict,
                message=f"{label}: {passed_count}/{len(results)} test case(s) passed in isolated Docker sandbox.",
                test_results=results,
                time_ms=round(max_time_ms, 2),
                memory_kb=None,
            )
        finally:
            sem.release()
