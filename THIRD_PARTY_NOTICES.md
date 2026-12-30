# Third-Party Licenses & Notices

InterviewX AI Community Edition is licensed under the **MIT License** (`LICENSE`).
Third-party software packages, browser vision assets, and runtime-downloaded AI/speech models remain subject to their own respective licenses and terms. The MIT License does **not** override or relicense third-party components.

> **Important License Notice (`PyMuPDF`)**: `PyMuPDF` (`>=1.25,<2.0`) is installed via `backend/requirements.txt` and is **dual-licensed under GNU Affero GPL v3 (`AGPL-3.0`) or an Artifex Commercial License**. If you distribute or operate a modified or networked derivative using PyMuPDF without a commercial Artifex license, AGPL-3.0 source-sharing requirements apply to the integrated work. PyMuPDF binaries are **not** bundled in this repository.

---

## 1. Python Backend Dependencies (`backend/requirements.txt`, installed via `pip`)

| Package | Inspected Version | License | Source | Notes / Restrictions |
| --- | --- | --- | --- | --- |
| `Django` | `5.2.20` | BSD-3-Clause | https://www.djangoproject.com/ | Permissive; preserve copyright/license notice |
| `channels` / `daphne` | `4.3.2` / `4.2.3` | BSD-3-Clause | https://github.com/django/channels | Permissive ASGI & WebSocket stack |
| `djangorestframework` | `3.18.3` | BSD-3-Clause | https://www.django-rest-framework.org/ | Permissive |
| `djangorestframework-simplejwt` | `5.5.1` | MIT | https://github.com/jazzband/djangorestframework-simplejwt | Permissive |
| `django-cors-headers` | `4.9.0` | MIT | https://github.com/adamchainz/django-cors-headers | Permissive |
| `django-filter` | `25.2` | BSD-3-Clause | https://github.com/carltongibson/django-filter | Permissive |
| `drf-spectacular` | `0.30.0` | BSD-3-Clause | https://github.com/tfranzel/drf-spectacular | Permissive OpenAPI schema generator |
| `python-dotenv` | `1.2.5` | BSD-3-Clause | https://github.com/theskumar/python-dotenv | Permissive |
| `psycopg[binary]` | `3.3.11` | LGPL-3.0-only | https://www.psycopg.org/ | Weak copyleft; installed at setup time |
| `Pillow` | `12.3.0` | MIT-CMU | https://python-pillow.org/ | Permissive |
| `PyMuPDF` | `1.28.2` | **AGPL-3.0 OR Artifex Commercial** | https://pymupdf.readthedocs.io/ | **Strong network copyleft (`AGPL-3.0`) unless commercially licensed** |
| `python-docx` | `1.2.0` | MIT | https://github.com/python-openxml/python-docx | Permissive |
| `httpx` | `0.29.0` | BSD-3-Clause | https://www.python-httpx.org/ | Permissive |
| `edge-tts` | `7.4.3` | LGPL-3.0-only AND MIT | https://github.com/rany2/edge-tts | Weak copyleft; sends synthesized question text online to Microsoft Edge Read Aloud service when enabled |
| `vosk` | `0.3.45` | Apache-2.0 | https://alphacephei.com/vosk/ | Offline STT runtime; models not bundled |
| `pywhispercpp` | `1.5.3` | MIT | https://github.com/absadiki/pywhispercpp | Wraps `whisper.cpp` (MIT); model weights not bundled |
| `numpy` | `2.6.0` | BSD-3-Clause / MIT / 0BSD / CC0-1.0 | https://numpy.org/ | Permissive |
| `jsonschema` | `4.26.0` | MIT | https://github.com/python-jsonschema/jsonschema | Permissive |
| `pytest` / `pytest-django` / `pytest-cov` | `9.2.0` / `4.14.0` / `7.1.0` | MIT / BSD-3-Clause / MIT | https://pytest.org/ | Dev/test dependencies |

---

## 2. Node.js Frontend Dependencies (`frontend/package.json`, installed via `npm`)

| Package | Inspected Version | License | Source |
| --- | --- | --- | --- |
| `next` / `eslint-config-next` | `15.5.31` | MIT | https://nextjs.org/ |
| `react` / `react-dom` | `19.3.1` | MIT | https://react.dev/ |
| `@mediapipe/tasks-vision` | `1.5.0` | Apache-2.0 | https://github.com/google-ai-edge/mediapipe |
| `@radix-ui/react-*` | `1.x` | MIT | https://www.radix-ui.com/ |
| `@tanstack/react-query` | `5.109.0` | MIT | https://tanstack.com/query |
| `@hookform/resolvers` | `5.9.2` | MIT | https://github.com/react-hook-form/resolvers |
| `axios` | `1.23.0` | MIT | https://axios-http.com/ |
| `class-variance-authority` | `0.7.1` | Apache-2.0 | https://github.com/joe-bell/cva |
| `clsx` | `2.1.1` | MIT | https://github.com/lukeed/clsx |
| `lucide-react` | `0.487.0` | ISC | https://lucide.dev/ |
| `react-hook-form` | `7.94.0` | MIT | https://react-hook-form.com/ |
| `recharts` | `3.11.3` | MIT | https://recharts.org/ |
| `sonner` | `2.0.8` | MIT | https://sonner.emilkowal.ski/ |
| `tailwind-merge` | `3.7.3` | MIT | https://github.com/dcastil/tailwind-merge |
| `zod` | `3.25.76` | MIT | https://zod.dev/ |
| `typescript` | `5.9.3` | Apache-2.0 | https://www.typescriptlang.org/ |
| `@playwright/test` | `1.66.1` | Apache-2.0 | https://playwright.dev/ |
| `vitest` / `@testing-library/*` | `3.2.7` / `16.3.3` | MIT | https://vitest.dev/ |

---

## 3. Bundled Browser Assets (`frontend/public/mediapipe/`)

The repository includes Google MediaPipe browser vision files so candidate camera integrity checks execute locally in the browser without calling external CDNs:
- `frontend/public/mediapipe/models/face_landmarker.task`
- `frontend/public/mediapipe/wasm/vision_wasm_internal.{js,wasm}`
- `frontend/public/mediapipe/wasm/vision_wasm_module_internal.{js,wasm}`

- **License**: **Apache License 2.0** (Google MediaPipe / AI Edge Tasks Vision, https://github.com/google-ai-edge/mediapipe).
- **Attribution**: Copyright Google LLC. Provided under Apache-2.0 for local on-device WebGL/WASM inference.

---

## 4. Runtime-Downloaded Models & External Services (NOT Bundled)

| Component | License / Terms | Download / Execution Behavior |
| --- | --- | --- |
| **Ollama Runtime** | MIT (`ollama/ollama`) | Installed separately from https://ollama.com/ |
| **`qwen3:4b` Model Weights** | **Apache License 2.0** (verified via `ollama show qwen3:4b --license`) | Pulled separately at install time (`ollama pull qwen3:4b`); ~2.5 GB; **not** stored in Git |
| **Whisper (`base.en` / `small.en` `ggml`)** | MIT (`ggerganov/whisper.cpp`, OpenAI Whisper MIT weights) | Downloaded/stored on host under `backend/private_storage/models/whisper/` (gitignored) |
| **Vosk (`vosk-model-small-en-us-0.15`)** | Apache-2.0 | Downloaded optionally to `VOICE_VOSK_MODEL_PATH` (gitignored) |
| **PostgreSQL 18** | PostgreSQL License (permissive) | Installed natively or via `postgres:18-alpine` container |
| **Microsoft Edge Online TTS (`edge-tts`)** | Third-party Microsoft Edge network endpoint | Disabled when offline/unavailable; falls back to Windows `LocalSapiTTSProvider` (`System.Speech`) |
