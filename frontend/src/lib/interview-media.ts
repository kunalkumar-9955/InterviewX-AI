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
