# Local AI Setup Guide (Ollama & Providers)

InterviewX AI prioritizes **local, private AI execution** through [Ollama](https://ollama.com/) so candidate resumes and interview transcripts do not leave your machine unless you explicitly enable an external provider.

## Default Model: `qwen3:4b`

- **Source**: https://ollama.com/library/qwen3
- **License**: **Apache License 2.0** (verified via `ollama show qwen3:4b --license`)
- **Download Size**: ~2.5 GB (`Q4_K_M`, 4.0B parameters)
- **Recommended Disk Space**: >= 6 GB free (for Ollama binary + model weights)
- **Memory (RAM / VRAM)**: Minimum **8 GB system RAM** (CPU-only); **16 GB RAM** or >= 4 GB GPU VRAM strongly recommended for smooth interactive latency alongside PostgreSQL, Chrome, and Next.js.

### Installation & Pull Commands

1. Download and install Ollama from https://ollama.com/.
2. Pull the default model:
   ```bash
   ollama pull qwen3:4b
   ```
3. Verify the model is available locally:
   ```bash
   ollama list
   curl http://127.0.0.1:11434/api/tags
   ```

## Inference Latency Expectations
- **Warm GPU / Apple Silicon / Fast CPU** (verified locally on Windows `127.0.0.1:11434`): ~**1.35 seconds** for compact structured JSON requests (`21` prompt tokens / `10` eval tokens); full interview turns and post-interview evaluations take **2–15+ seconds** depending on context length and CPU/GPU load.
- Always keep `OLLAMA_THINK=False` (default in `backend/config/settings.py`) so hidden `<think>` reasoning tokens are suppressed cleanly from structured JSON outputs and candidate UIs.

## Switching Models or Disabling AI

Configure `backend/.env`:
```env
AI_ENABLED=True
AI_PROVIDER=ollama
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=qwen3:4b
OLLAMA_THINK=False
AI_TIMEOUT_SECONDS=90
```
- To test offline degradation safely, set `AI_PROVIDER=disabled` or `AI_ENABLED=False`: deterministic resume parsing, interview orchestration errors, and billing/admin modules continue degrading honestly without fabricating AI scores.
- To integrate another LLM vendor later, implement `BaseAIProvider` (`backend/apps/resumes/services/ai_provider.py`) and `BaseEvaluationProvider` (`backend/apps/evaluations/providers/base.py`). Never expose external API keys in frontend `.env` files.
