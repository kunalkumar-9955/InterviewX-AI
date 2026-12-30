# AI Setup Guide — Local Ollama Models & Optional AI-Assisted Installation

This document covers two distinct AI topics cleanly:
1. **Application AI Runtime**: Configuring local [Ollama](https://ollama.com/) (`qwen3:4b`) so InterviewX AI's resume analysis, dynamic interviews, and evaluation reports run privately on your machine.
2. **Optional AI-Assisted Setup**: Using an external coding AI agent (optional helper workflow) to automate project installation safely.

---

## Part 1: Local Application AI Runtime (`Ollama` + `qwen3:4b`)

InterviewX AI prioritizes **local, private AI execution** through [Ollama](https://ollama.com/) so candidate resumes and interview transcripts do not leave your machine unless you explicitly configure a different provider.

### Default Model: `qwen3:4b`

- **Source**: https://ollama.com/library/qwen3
- **License**: **Apache License 2.0** (verified via `ollama show qwen3:4b --license`)
- **Download Size**: ~2.5 GB (`Q4_K_M`, 4.0B parameters)
- **Recommended Disk Space**: >= 6 GB free (Ollama runtime + model weights)
- **Memory (RAM / VRAM)**: Minimum **8 GB system RAM** (CPU-only); **16 GB RAM** or >= 4 GB GPU VRAM strongly recommended for smooth interactive latency alongside PostgreSQL, Chrome, and Next.js.

### Installation & Pull Commands

1. Download and install Ollama from [https://ollama.com/](https://ollama.com/).
2. Pull the default model:
   ```bash
   ollama pull qwen3:4b
   ```
3. Verify the model is available locally:
   ```bash
   ollama list
   curl http://127.0.0.1:11434/api/tags
   ```

### Inference Latency Expectations
- **Verified Local Measurement (`127.0.0.1:11434`, `qwen3:4b`)**: ~**1.35 seconds** for compact structured JSON probes (`21` prompt tokens / `10` eval tokens); full interview turns and post-interview evaluations take **2–15+ seconds** depending on context size and CPU/GPU utilization.
- Keep `OLLAMA_THINK=False` (default in `backend/config/settings.py`) so hidden `<think>` reasoning tokens are suppressed cleanly from structured JSON outputs and candidate UIs.

### Environment Configuration & Disabling AI

In `backend/.env`:
```env
AI_ENABLED=True
AI_PROVIDER=ollama
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=qwen3:4b
OLLAMA_THINK=False
AI_TIMEOUT_SECONDS=90
```
- To test offline degradation safely, set `AI_PROVIDER=disabled` or `AI_ENABLED=False`: deterministic resume parsing, auth, billing/admin, and API validation remain usable while AI-dependent operations report unavailability honestly without fabricating scores.
- To integrate another provider later, implement `BaseAIProvider` (`backend/apps/resumes/services/ai_provider.py`) and `BaseEvaluationProvider` (`backend/apps/evaluations/providers/base.py`). Never place private API keys in `frontend/.env.local`.

---

## Part 2: Optional AI-Assisted Project Installation

> **Important**: You do **not** need an AI coding assistant to install or use InterviewX AI. Standard terminal scripts (`setup-windows.ps1` + `start.bat`, `setup-macos.sh`, `setup-linux.sh`) install everything cleanly on their own. See [Installation Guide — Method A](installation.md).

If you prefer letting a coding AI agent (ChatGPT/Codex, Claude Code, Antigravity, Cursor, etc.) inspect your machine and automate the setup steps:
1. Clone [https://github.com/kunalkumar-9955/InterviewX-AI.git](https://github.com/kunalkumar-9955/InterviewX-AI.git) and open the folder in an AI tool that has workspace and terminal access.
2. Paste the copy-paste master prompt from **[AI_SETUP_PROMPT.md](../AI_SETUP_PROMPT.md)**.
3. Review the agent's plan before granting permission for any system-level command, and **never paste database passwords or secrets into AI chat**.

### Guardrails Enforced by `AI_SETUP_PROMPT.md`
- Never deletes existing PostgreSQL databases or overwrites an existing `.env` / `.env.local` without backup and approval.
- Never prints or leaks local secrets (`DJANGO_SECRET_KEY`, `POSTGRES_PASSWORD`, API keys).
- Never modifies firewall/antivirus rules or pushes anything to GitHub.
- Stops and gives exact manual instructions whenever GUI software installation, OS administrator privileges, or credential input is required.
