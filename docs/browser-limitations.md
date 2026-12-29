# Supported Browsers & Hardware Limitations (Phase 7)

## Browser Compatibility Matrix

| Capability | Chrome / Edge (Chromium 110+) | Firefox (120+) | Safari (17+) | Headless / CI Chromium |
|---|---|---|---|---|
| Visibility & Focus API (`visibilitychange`, `blur`) | Supported | Supported | Supported | Supported |
| Clipboard / Shortcut DOM hooks | Supported | Supported | Supported | Supported |
| Fullscreen API (`requestFullscreen`) | User-gesture required | User-gesture required | Limited on iOS | Optional (`--use-fake-ui` / gesture) |
| Local Vision (`@mediapipe/tasks-vision`) | WebGL GPU / WASM CPU | WASM CPU / WebGL | Partial WebGL | Falls back to CPU WASM or `unavailable` |
| Local Audio VAD (`Web Audio API`) | Supported | Supported | User-gesture AudioContext | Supported with fake audio capture |

---

## Explicit Security & Sensor Boundaries

1. **Fullscreen Cannot Lock the Operating System**: Browser security intentionally lets candidates exit fullscreen via `Esc`, `Alt+Tab`, OS shortcuts, or multi-display focus changes. InterviewX AI detects and records exits with timestamps rather than making deceptive claims about OS lockdown.
2. **External Devices Cannot Be Observed**: Smartphones, second monitors, or off-camera notes cannot be reliably inferred from a standard webcam.
3. **Head Pose & Gaze Are Indicative Only**: Thinking away from the screen, reading prompts, wearing glasses, or low lighting can trigger conservative off-screen/absent checks. Events require sustained observation windows (`4–6s`) and serve solely as human-review signals.
4. **Acoustic Differentiation Limits**: Spectral band splitting separates steady low-frequency mechanical rumble (`<250 Hz` fans/AC) and sharp keyboard transients (`>4000 Hz`) from voice-band energy (`300–3400 Hz`), and suppresses evaluation while AI TTS audio is playing. However, loud nearby voices or TVs cannot be biometrically separated and are labeled `uncertain`.
5. **Offline / Restricted Asset Fallback**: Local WASM (`frontend/public/mediapipe/wasm/vision_wasm_*`) and `face_landmarker.task` are served directly from InterviewX AI static assets. If WebGL/WASM initialization still fails on a constrained device, `vision_model_status` is explicitly marked `"unavailable"` and never displays fake `"Face Present"` indicators.
