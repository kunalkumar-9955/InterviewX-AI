# Voice & Speech Setup Guide

Phase 4 supports real-time speech interviews with pluggable STT and TTS adapters (`backend/apps/voice/`).

## Speech-to-Text (STT)

Configured via `VOICE_STT_PROVIDER` in `backend/.env`:
1. **`local_whisper` (Default)** (`pywhispercpp`):
   - Runs `whisper.cpp` locally with `VOICE_WHISPER_MODEL=base.en` (or `small.en`).
   - Models are **not** bundled in Git; download/place `ggml-base.en.bin` into `backend/private_storage/models/whisper/` (or `VOICE_WHISPER_MODELS_DIR`).
2. **`local_vosk`**:
   - Offline Kaldi speech recognition (`vosk`), expecting an extracted English model (such as `vosk-model-small-en-us-0.15`) at `VOICE_VOSK_MODEL_PATH`.
3. **`browser_web_speech`**:
   - Adapter for browser `SpeechRecognition` where supported.
4. **`disabled`**:
   - Uses text input fallback inside the Active Interview Studio without audio transcription.

## Text-to-Speech (TTS)

Configured via `VOICE_TTS_PROVIDER` & `VOICE_TTS_FALLBACK_PROVIDER`:
1. **`edge_tts` (Default)**:
   - Produces natural English neural speech with word-level boundary synchronization (`WordBoundary` timestamps).
   - **Network Notice**: `edge-tts` transmits synthesized interview question text over HTTPS to Microsoft Edge's online Read Aloud endpoint. It requires internet access.
2. **`local_sapi` (Offline Fallback on Windows)**:
   - Uses Windows built-in `System.Speech.Synthesis.SpeechSynthesizer` locally with zero external network transmission when offline or when `edge-tts` fails.
3. **`disabled`**:
   - Disables synthesized speech; interview questions render text-only.

To enforce strictly offline voice synthesis on Windows, set:
```env
VOICE_TTS_PROVIDER=local_sapi
VOICE_TTS_ALLOW_EXTERNAL_PROVIDER=False
```
