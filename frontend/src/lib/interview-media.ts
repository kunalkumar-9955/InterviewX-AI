export interface FullscreenActionResult {
  ok: boolean;
  error?: string;
}

type SharedWindow = Window & {
  __ivxSharedAudioCtx?: AudioContext;
  __ivxSharedFallbackAudio?: HTMLAudioElement;
};

/**
 * Create/resume a singleton Web Audio AudioContext synchronously inside a user gesture
 * (such as clicking Start Interview or Finish Answer) so asynchronous TTS playback
 * after LLM + TTS generation is never blocked by browser autoplay policies.
 */
export function unlockSharedAudioOutput(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const win = window as SharedWindow;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;

  try {
    if (!win.__ivxSharedAudioCtx || win.__ivxSharedAudioCtx.state === "closed") {
      win.__ivxSharedAudioCtx = new Ctor();
    }
    const ctx = win.__ivxSharedAudioCtx;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    // Play a 1-sample silent buffer synchronously to permanently unlock audio output
    const silent = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = silent;
    src.connect(ctx.destination);
    src.start(0);

    if (!win.__ivxSharedFallbackAudio && typeof Audio !== "undefined") {
      win.__ivxSharedFallbackAudio = new Audio();
      win.__ivxSharedFallbackAudio.muted = true;
      void win.__ivxSharedFallbackAudio.play().catch(() => {});
    }
    return ctx;
  } catch {
    return null;
  }
}

export function getSharedAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const win = window as SharedWindow;
  if (win.__ivxSharedAudioCtx && win.__ivxSharedAudioCtx.state !== "closed") {
    return win.__ivxSharedAudioCtx;
  }
  return null;
}

export function isDocumentFullscreen(): boolean {
  if (typeof document === "undefined") return false;
  return Boolean(document.fullscreenElement);
}

/**
 * Trigger requestFullscreen directly inside a user gesture handler.
 */
export async function requestInterviewFullscreen(): Promise<FullscreenActionResult> {
  if (typeof document === "undefined") {
    return { ok: false, error: "Fullscreen is unavailable outside the browser." };
  }
  const el = document.documentElement as HTMLElement & {
    webkitRequestFullscreen?: () => Promise<void> | void;
  };
  if (document.fullscreenElement) {
    return { ok: true };
  }
  try {
    if (typeof el.requestFullscreen === "function") {
      await el.requestFullscreen();
      return { ok: true };
    }
    if (typeof el.webkitRequestFullscreen === "function") {
      await el.webkitRequestFullscreen();
      return { ok: true };
    }
    return { ok: false, error: "This browser does not support the Fullscreen API." };
  } catch (err) {
    const message =
      err instanceof Error && err.message
        ? err.message
        : "Browser denied fullscreen activation.";
    return { ok: false, error: message };
  }
}

export async function exitInterviewFullscreen(): Promise<void> {
  if (typeof document === "undefined") return;
  try {
    if (document.fullscreenElement && typeof document.exitFullscreen === "function") {
      await document.exitFullscreen();
    }
  } catch {
    // ignore exit errors when document is already unmounted/non-fullscreen
  }
}

/**
 * Downsample mono Float32 PCM audio to 16kHz Int16 PCM using a weighted linear-phase
 * anti-aliasing window (avoids high-frequency consonant aliasing when browser captures at 44.1/48kHz).
 */
export function resampleMonoFloat32ToInt16(
  input: Float32Array,
  inputSampleRate: number,
  targetSampleRate = 16000
): Int16Array {
  if (input.length === 0) {
    return new Int16Array(0);
  }
  const srcRate = Math.max(8000, inputSampleRate || targetSampleRate);
  if (srcRate === targetSampleRate) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i += 1) {
      const clamped = Math.max(-1, Math.min(1, input[i]));
      out[i] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    }
    return out;
  }

  const ratio = srcRate / targetSampleRate;
  const outputLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(outputLength);

  if (ratio > 1) {
    // Anti-aliased triangle low-pass kernel across [center - radius, center + radius]
    const radius = Math.max(1, ratio * 0.85);
    for (let i = 0; i < outputLength; i += 1) {
      const center = (i + 0.5) * ratio - 0.5;
      const start = Math.max(0, Math.floor(center - radius));
      const end = Math.min(input.length - 1, Math.ceil(center + radius));
      let acc = 0;
      let weightSum = 0;
      for (let j = start; j <= end; j += 1) {
        const w = Math.max(0, 1 - Math.abs(j - center) / radius);
        acc += input[j] * w;
        weightSum += w;
      }
      const sample =
        weightSum > 0 ? acc / weightSum : input[Math.min(input.length - 1, Math.round(center))];
      const clamped = Math.max(-1, Math.min(1, sample));
      out[i] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    }
    return out;
  }

  // Upsampling (if ever given <16kHz source): linear interpolation
  for (let i = 0; i < outputLength; i += 1) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = input[Math.min(input.length - 1, idx)];
    const s1 = input[Math.min(input.length - 1, idx + 1)];
    const clamped = Math.max(-1, Math.min(1, s0 + (s1 - s0) * frac));
    out[i] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
  }
  return out;
}

/**
 * Strip duplicate prefix overlap when merging committed segments with cumulative partial hypotheses.
 */
export function mergeTranscriptWithoutOverlap(
  committed: string,
  partial: string
): { committed: string; suffix: string; combined: string } {
  const c = committed.trim().replace(/\s+/g, " ");
  const p = partial.trim().replace(/\s+/g, " ");
  if (!c) return { committed: "", suffix: p, combined: p };
  if (!p) return { committed: c, suffix: "", combined: c };

  const cLower = c.toLowerCase();
  const pLower = p.toLowerCase();
  if (pLower === cLower) {
    return { committed: c, suffix: "", combined: c };
  }
  if (pLower.startsWith(`${cLower} `)) {
    const suffix = p.slice(c.length).trim();
    return { committed: c, suffix, combined: suffix ? `${c} ${suffix}` : c };
  }
  if (cLower.endsWith(` ${pLower}`)) {
    return { committed: c, suffix: "", combined: c };
  }

  // Check word-boundary suffix-prefix overlap (e.g., committed="... django rest" & partial="rest framework")
  const cWords = c.split(" ");
  const pWords = p.split(" ");
  const maxOverlap = Math.min(cWords.length, pWords.length);
  let overlap = 0;
  for (let len = maxOverlap; len >= 1; len -= 1) {
    const cSlice = cWords.slice(cWords.length - len).join(" ").toLowerCase();
    const pSlice = pWords.slice(0, len).join(" ").toLowerCase();
    if (cSlice === pSlice) {
      overlap = len;
      break;
    }
  }
  const suffix = pWords.slice(overlap).join(" ").trim();
  return {
    committed: c,
    suffix,
    combined: suffix ? `${c} ${suffix}` : c,
  };
}
