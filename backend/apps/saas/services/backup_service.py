import hashlib
import os
from pathlib import Path
import shutil
import subprocess
from typing import Any
import uuid

from django.conf import settings
from django.utils import timezone
import psycopg

from apps.saas.models import DatabaseBackupRecord
from apps.saas.services.audit_service import record_platform_audit


def _find_pg_tool(tool_name: str) -> str | None:
    exe = f"{tool_name}.exe" if os.name == "nt" else tool_name
    configured_dir = os.getenv("PG_BIN_DIR", "").strip()
    if configured_dir:
        cand = Path(configured_dir) / exe
        if cand.exists():
            return str(cand)

    found = shutil.which(tool_name)
    if found:
        return found

    if os.name == "nt":
        for version in ("18", "17", "16", "15"):
            for base in (
                Path(os.environ.get("LOCALAPPDATA", "")) / "Programs" / "PostgreSQL" / version / "bin",
                Path("C:/Program Files/PostgreSQL") / version / "bin",
            ):
                cand = base / exe
                if cand.exists():
                    return str(cand)
    return None


def get_backup_directory() -> Path:
    root = Path(getattr(settings, "PRIVATE_STORAGE_ROOT", Path(settings.BASE_DIR) / "private_storage"))
    backup_dir = root / "backups"
    backup_dir.mkdir(parents=True, exist_ok=True)
    return backup_dir


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def create_database_backup(*, actor=None, notes: str = "") -> DatabaseBackupRecord:
    """Create a real PostgreSQL custom-format dump via pg_dump and compute its SHA-256 checksum."""
    pg_dump = _find_pg_tool("pg_dump")
    if not pg_dump:
        raise RuntimeError("pg_dump executable not found; configure PG_BIN_DIR in environment.")

    db_cfg = settings.DATABASES["default"]
    backup_dir = get_backup_directory()
    stamp = timezone.now().strftime("%Y%m%d_%H%M%S")
    file_name = f"interviewx_db_{stamp}_{uuid.uuid4().hex[:6]}.dump"
    dest = backup_dir / file_name

    env = os.environ.copy()
    if db_cfg.get("PASSWORD"):
        env["PGPASSWORD"] = str(db_cfg["PASSWORD"])

    cmd = [
        pg_dump,
        "--format=custom",
        "--no-owner",
        "--no-privileges",
        "-h",
        str(db_cfg.get("HOST", "127.0.0.1")),
        "-p",
        str(db_cfg.get("PORT", "5432")),
        "-U",
        str(db_cfg.get("USER", "postgres")),
        "-f",
        str(dest),
        str(db_cfg.get("NAME", "interviewx_db")),
    ]

    try:
        subprocess.run(cmd, env=env, check=True, capture_output=True, text=True, timeout=120)
        size = dest.stat().st_size
        checksum = _sha256_file(dest)
        rec = DatabaseBackupRecord.objects.create(
            file_name=file_name,
            file_size_bytes=size,
            checksum_sha256=checksum,
            status=DatabaseBackupRecord.Status.CREATED,
            verification_notes=notes[:500] or "Dump created; run verify to validate archive.",
            created_by=actor if getattr(actor, "pk", None) else None,
        )
        record_platform_audit(
            actor=actor,
            action="database.backup_created",
            target_type="DatabaseBackupRecord",
            target_id=str(rec.id),
            details={"file_name": file_name, "size_bytes": size},
        )
        return rec
    except Exception as exc:
        if dest.exists():
            dest.unlink(missing_ok=True)
        rec = DatabaseBackupRecord.objects.create(
            file_name=file_name,
            status=DatabaseBackupRecord.Status.FAILED,
            verification_notes=f"Backup failed: {type(exc).__name__}",
            created_by=actor if getattr(actor, "pk", None) else None,
        )
        raise RuntimeError(f"Database backup failed: {type(exc).__name__}") from exc


def verify_database_backup(
    *,
    backup: DatabaseBackupRecord,
    actor=None,
    test_isolated_restore: bool = False,
) -> DatabaseBackupRecord:
    """Validate SHA-256 integrity, pg_restore TOC, and optionally test restore in an isolated temp DB."""
    backup_path = get_backup_directory() / backup.file_name
    if not backup_path.exists():
        backup.status = DatabaseBackupRecord.Status.FAILED
        backup.verification_notes = "Backup file missing on disk."
        backup.save(update_fields=["status", "verification_notes", "updated_at"])
        raise FileNotFoundError("Backup archive not found on disk.")

    actual_hash = _sha256_file(backup_path)
    if backup.checksum_sha256 and actual_hash != backup.checksum_sha256:
        backup.status = DatabaseBackupRecord.Status.FAILED
        backup.verification_notes = "SHA-256 checksum mismatch."
        backup.save(update_fields=["status", "verification_notes", "updated_at"])
        raise ValueError("Backup checksum verification failed.")

    pg_restore = _find_pg_tool("pg_restore")
    if not pg_restore:
        raise RuntimeError("pg_restore executable not found; configure PG_BIN_DIR in environment.")

    list_res = subprocess.run(
        [pg_restore, "--list", str(backup_path)],
        capture_output=True,
        text=True,
        timeout=60,
    )
    if list_res.returncode != 0 or not list_res.stdout.strip():
        backup.status = DatabaseBackupRecord.Status.FAILED
        backup.verification_notes = "pg_restore TOC validation failed."
        backup.save(update_fields=["status", "verification_notes", "updated_at"])
        raise RuntimeError("pg_restore TOC validation failed.")

    toc_lines = [ln for ln in list_res.stdout.splitlines() if ln.strip() and not ln.startswith(";")]
    notes_parts = [f"SHA-256 verified; pg_restore TOC valid ({len(toc_lines)} entries)."]

    if test_isolated_restore:
        db_cfg = settings.DATABASES["default"]
        temp_db = f"interviewx_verify_{uuid.uuid4().hex[:8]}"
        env = os.environ.copy()
        if db_cfg.get("PASSWORD"):
            env["PGPASSWORD"] = str(db_cfg["PASSWORD"])
        conninfo = (
            f"host={db_cfg.get('HOST', '127.0.0.1')} "
            f"port={db_cfg.get('PORT', '5432')} "
            f"user={db_cfg.get('USER', 'postgres')} "
            f"password={db_cfg.get('PASSWORD', '')} "
            f"dbname={db_cfg.get('NAME', 'interviewx_db')}"
        )
        with psycopg.connect(conninfo, autocommit=True) as conn:
            conn.execute(f"CREATE DATABASE {temp_db};")
            try:
                subprocess.run(
                    [
                        pg_restore,
                        "--no-owner",
                        "--no-privileges",
                        "-h",
                        str(db_cfg.get("HOST", "127.0.0.1")),
                        "-p",
                        str(db_cfg.get("PORT", "5432")),
                        "-U",
                        str(db_cfg.get("USER", "postgres")),
                        "-d",
                        temp_db,
                        str(backup_path),
                    ],
                    env=env,
                    check=True,
                    capture_output=True,
                    text=True,
                    timeout=120,
                )
                temp_conninfo = conninfo.replace(
                    f"dbname={db_cfg.get('NAME', 'interviewx_db')}", f"dbname={temp_db}"
                )
                with psycopg.connect(temp_conninfo) as verify_conn:
                    row = verify_conn.execute("SELECT COUNT(*) FROM users;").fetchone()
                    notes_parts.append(f"Isolated temp DB restore OK (users={row[0]}).")
            finally:
                conn.execute(
                    f"SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '{temp_db}' AND pid <> pg_backend_pid();"
                )
                conn.execute(f"DROP DATABASE IF EXISTS {temp_db};")

    backup.status = DatabaseBackupRecord.Status.VERIFIED
    backup.verified_at = timezone.now()
    backup.verification_notes = " ".join(notes_parts)[:1000]
    backup.save(update_fields=["status", "verified_at", "verification_notes", "updated_at"])

    record_platform_audit(
        actor=actor,
        action="database.backup_verified",
        target_type="DatabaseBackupRecord",
        target_id=str(backup.id),
        details={"isolated_restore": test_isolated_restore, "toc_entries": len(toc_lines)},
    )
    return backup


def scan_orphan_uploaded_files(*, delete_orphans: bool = False) -> dict[str, Any]:
    """Identify uploaded files not referenced by any Resume or UserProfile row."""
    from apps.resumes.models import Resume
    from apps.users.models import UserProfile

    referenced_resumes = set(
        Resume.objects.exclude(stored_file="").values_list("stored_file", flat=True)
    )
    resumes_root = Path(getattr(settings, "PRIVATE_STORAGE_ROOT", Path(settings.BASE_DIR) / "private_storage")) / "resumes"
    orphan_files: list[str] = []

    if resumes_root.exists():
        for file_path in resumes_root.rglob("*"):
            if file_path.is_file():
                rel = str(
                    file_path.relative_to(Path(getattr(settings, "PRIVATE_STORAGE_ROOT")))
                ).replace("\\", "/")
                if rel not in referenced_resumes:
                    orphan_files.append(rel)
                    if delete_orphans:
                        file_path.unlink(missing_ok=True)

    profile_refs = set(
        UserProfile.objects.exclude(profile_image="").values_list("profile_image", flat=True)
    )
    profiles_root = Path(settings.MEDIA_ROOT) / "profiles"
    if profiles_root.exists():
        for file_path in profiles_root.rglob("*"):
            if file_path.is_file():
                rel = str(file_path.relative_to(Path(settings.MEDIA_ROOT))).replace("\\", "/")
                if rel not in profile_refs:
                    orphan_files.append(rel)
                    if delete_orphans:
                        file_path.unlink(missing_ok=True)

    return {
        "orphan_count": len(orphan_files),
        "deleted": bool(delete_orphans),
        "sample": orphan_files[:20],
    }
