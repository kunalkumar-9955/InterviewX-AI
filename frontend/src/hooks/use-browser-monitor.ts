"use client";

import { useEffect, useRef } from "react";

import type { ProctoringEventInput } from "@/types/proctoring";

interface UseBrowserMonitorOptions {
  enabled: boolean;
  sessionKey: string | null;
  assessmentLabel?: string;
  blockContextMenuAndCopy?: boolean;
  onEmitEvent: (event: ProctoringEventInput) => void;
  onFullscreenStateChange?: (isFullscreen: boolean) => void;
}

const DEFAULT_COOLDOWN_MS = 8000;

export function useBrowserMonitor({
  enabled,
  sessionKey,
  assessmentLabel = "assessment",
  blockContextMenuAndCopy = false,
  onEmitEvent,
  onFullscreenStateChange,
}: UseBrowserMonitorOptions) {
  const hiddenAtRef = useRef<number | null>(null);
  const blurredAtRef = useRef<number | null>(null);
  const lastEmittedRef = useRef<Record<string, number>>({});
  const onEmitRef = useRef(onEmitEvent);
  const onFsChangeRef = useRef(onFullscreenStateChange);

  useEffect(() => {
    onEmitRef.current = onEmitEvent;
  }, [onEmitEvent]);

  useEffect(() => {
    onFsChangeRef.current = onFullscreenStateChange;
  }, [onFullscreenStateChange]);

  useEffect(() => {
    if (!enabled || typeof window === "undefined" || typeof document === "undefined") {
      return;
    }

    const emitDebounced = (
      eventType: ProctoringEventInput["event_type"],
      opts: Partial<ProctoringEventInput> & { cooldownMs?: number } = {}
    ) => {
      const now = Date.now();
      const cooldown = opts.cooldownMs ?? DEFAULT_COOLDOWN_MS;
      const last = lastEmittedRef.current[eventType] ?? 0;
      if (now - last < cooldown) {
        return;
      }
      lastEmittedRef.current[eventType] = now;
      onEmitRef.current({
        event_type: eventType,
        confidence: opts.confidence ?? 1.0,
        duration_ms: opts.duration_ms ?? 0,
        verification_status: opts.verification_status ?? "confirmed",
        detection_source: opts.detection_source ?? "browser_dom",
        related_assessment_label: assessmentLabel,
        metadata: opts.metadata ?? {},
      });
    };

    // Detect unexpected reload if previous unload left reload marker for this session
    if (sessionKey) {
      const reloadKey = `ivx_proctor_active_${sessionKey}`;
      if (window.sessionStorage.getItem(reloadKey) === "reloading") {
        window.sessionStorage.removeItem(reloadKey);
        emitDebounced("unexpected_reload", {
          detection_source: "client_lifecycle",
          cooldownMs: 2000,
        });
      }
      window.sessionStorage.setItem(reloadKey, "active");
    }

    const handleVisibilityChange = () => {
      if (document.hidden) {
        hiddenAtRef.current = Date.now();
        emitDebounced("tab_hidden", {
          cooldownMs: 5000,
          metadata: { hidden: true },
        });
      } else if (hiddenAtRef.current !== null) {
        const duration = Math.max(0, Date.now() - hiddenAtRef.current);
        hiddenAtRef.current = null;
        if (duration >= 1000) {
          emitDebounced("tab_hidden", {
            duration_ms: duration,
            cooldownMs: 2000,
            metadata: { returned_after_ms: duration },
          });
        }
      }
    };

    const handleWindowBlur = () => {
      blurredAtRef.current = Date.now();
      emitDebounced("window_blur", {
        verification_status: "uncertain",
        cooldownMs: 10000,
      });
    };

    const handleWindowFocus = () => {
      if (blurredAtRef.current !== null) {
        blurredAtRef.current = null;
      }
    };

    const handleFullscreenChange = () => {
      const fs = Boolean(document.fullscreenElement);
      onFsChangeRef.current?.(fs);
      emitDebounced(fs ? "fullscreen_entered" : "fullscreen_exited", {
        cooldownMs: 1500,
        metadata: { fullscreen: fs },
      });
    };

    const handleCopy = (e: ClipboardEvent) => {
      if (blockContextMenuAndCopy) {
        e.preventDefault();
      }
      emitDebounced("copy_attempt", { cooldownMs: 5000 });
    };

    const handlePaste = (e: ClipboardEvent) => {
      if (blockContextMenuAndCopy) {
        e.preventDefault();
      }
      emitDebounced("paste_attempt", { cooldownMs: 5000 });
    };

    const handleContextMenu = (e: MouseEvent) => {
      if (blockContextMenuAndCopy) {
        e.preventDefault();
      }
      emitDebounced("context_menu_attempt", { cooldownMs: 6000 });
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const devtoolsShortcut =
        e.key === "F12" ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && (key === "i" || key === "j" || key === "c")) ||
        ((e.ctrlKey || e.metaKey) && key === "u");
      if (devtoolsShortcut) {
        if (blockContextMenuAndCopy) e.preventDefault();
        emitDebounced("shortcut_attempt", {
          cooldownMs: 6000,
          metadata: { key: e.key, ctrl: e.ctrlKey, shift: e.shiftKey },
        });
      }
    };

    const handleBeforeUnload = () => {
      if (sessionKey) {
        window.sessionStorage.setItem(`ivx_proctor_active_${sessionKey}`, "reloading");
      }
      emitDebounced("page_unload", {
        detection_source: "client_lifecycle",
        cooldownMs: 2000,
      });
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", handleWindowBlur);
    window.addEventListener("focus", handleWindowFocus);
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("copy", handleCopy);
    document.addEventListener("paste", handlePaste);
    document.addEventListener("contextmenu", handleContextMenu);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleWindowBlur);
      window.removeEventListener("focus", handleWindowFocus);
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("copy", handleCopy);
      document.removeEventListener("paste", handlePaste);
      document.removeEventListener("contextmenu", handleContextMenu);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      if (sessionKey) {
        window.sessionStorage.removeItem(`ivx_proctor_active_${sessionKey}`);
      }
    };
  }, [assessmentLabel, blockContextMenuAndCopy, enabled, sessionKey]);
}
