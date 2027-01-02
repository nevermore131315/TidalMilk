import { useEffect, useRef, useState } from "react";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import { useTranslation } from "react-i18next";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  milkBackAtom,
  milkBlockedAtom,
  milkHoldAtom,
  milkPresetAtom,
  milkSkipAtom,
  milkTakeoverAtom,
  milkVisibleAtom,
} from "../atoms/visualizer";
import { useEscapeDismiss } from "../hooks/useEscapeDismiss";
import { DISMISS_PRIORITY } from "../lib/dismissStack";
import { PresetDeck } from "../lib/presetDeck";
import { formatCombo, shortcutsAtom } from "../lib/shortcuts";

const PRESET_MS = 30_000;
const BLEND_SECONDS = 2.7;
const CURSOR_HIDE_MS = 2_000;
const HINTS_MS = 4_000;
const FRAME_SAMPLES = 1024;

/** Draws until the returned function is called. */
async function startVisualizer(
  canvas: HTMLCanvasElement,
  store: ReturnType<typeof useStore>,
  isStopped: () => boolean,
): Promise<() => void> {
  // Loaded on first use: together they are larger than the rest of the app.
  const [{ default: butterchurn }, { default: presetPack }] = await Promise.all(
    [import("butterchurn"), import("butterchurn-presets")],
  );
  if (isStopped()) return () => {};

  const presets = presetPack.getPresets();
  const deck = new PresetDeck(Object.keys(presets));
  const size = () => ({
    width: Math.max(1, Math.round(canvas.clientWidth)),
    height: Math.max(1, Math.round(canvas.clientHeight)),
  });
  let { width, height } = size();
  canvas.width = width;
  canvas.height = height;
  // No AudioContext: samples come from the player's own output, and a context
  // would open a second audio stream beside an exclusive-mode DAC.
  const visualizer = butterchurn.createVisualizer(null, canvas, {
    width,
    height,
    pixelRatio: 1,
    textureRatio: 1,
  });

  let changedAt = 0;
  const show = (name: string | null, blend: number) => {
    if (!name) return;
    changedAt = performance.now();
    visualizer.loadPreset(presets[name], blend);
    store.set(milkPresetAtom, name);
  };
  const showNext = (blend: number) =>
    show(deck.next(store.get(milkBlockedAtom)), blend);
  showNext(0);
  const unsubscribeSkip = store.sub(milkSkipAtom, () =>
    showNext(BLEND_SECONDS),
  );
  const unsubscribeBack = store.sub(milkBackAtom, () =>
    show(deck.back(store.get(milkBlockedAtom)), BLEND_SECONDS),
  );
  // A released visual gets its full time again, rather than leaving at once.
  const unsubscribeHold = store.sub(milkHoldAtom, () => {
    changedAt = performance.now();
  });

  const left = new Uint8Array(FRAME_SAMPLES).fill(128);
  const right = new Uint8Array(FRAME_SAMPLES).fill(128);
  const mono = new Uint8Array(FRAME_SAMPLES).fill(128);
  let asking = false;
  const refreshAudio = () => {
    // One request at a time, so a slow bridge skips samples instead of queueing.
    if (asking) return;
    asking = true;
    invoke<ArrayBuffer>("visualizer_frame")
      .then((buffer) => {
        const bytes = new Uint8Array(buffer);
        if (bytes.length !== FRAME_SAMPLES * 2) return;
        left.set(bytes.subarray(0, FRAME_SAMPLES));
        right.set(bytes.subarray(FRAME_SAMPLES));
        for (let i = 0; i < FRAME_SAMPLES; i++)
          mono[i] = (left[i] + right[i]) >> 1;
      })
      .catch(() => {})
      .finally(() => {
        asking = false;
      });
  };

  let raf = 0;
  const tick = () => {
    raf = requestAnimationFrame(tick);
    const now = size();
    if (now.width !== width || now.height !== height) {
      ({ width, height } = now);
      canvas.width = width;
      canvas.height = height;
      visualizer.setRendererSize(width, height);
    }
    if (performance.now() - changedAt > PRESET_MS && !store.get(milkHoldAtom))
      showNext(BLEND_SECONDS);
    refreshAudio();
    visualizer.render({
      audioLevels: {
        timeByteArray: mono,
        timeByteArrayL: left,
        timeByteArrayR: right,
      },
    });
  };
  raf = requestAnimationFrame(tick);

  return () => {
    cancelAnimationFrame(raf);
    unsubscribeSkip();
    unsubscribeBack();
    unsubscribeHold();
    store.set(milkHoldAtom, false);
    store.set(milkPresetAtom, null);
    // Browsers cap live WebGL contexts; toggling would otherwise use them up.
    canvas
      .getContext("webgl2")
      ?.getExtension("WEBGL_lose_context")
      ?.loseContext();
  };
}

function MilkCanvas({ takeover }: { takeover: boolean }) {
  const store = useStore();
  const ref = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let stopped = false;
    let stop = () => {};
    startVisualizer(canvas, store, () => stopped)
      .then((fn) => {
        if (stopped) fn();
        else stop = fn;
      })
      .catch((err) => {
        console.error("Visualizer failed to start:", err);
        setFailed(true);
      });
    return () => {
      stopped = true;
      stop();
    };
  }, [store]);

  return (
    <canvas
      ref={ref}
      data-testid="milk-canvas"
      className={`absolute inset-0 w-full h-full ${failed ? "hidden" : ""} ${
        takeover ? "z-[9998]" : "z-0 pointer-events-none"
      }`}
    />
  );
}

/** The keys that work during a takeover, shown as it starts. */
function KeyHints() {
  const { t } = useTranslation("browse");
  const keys = useAtomValue(shortcutsAtom);
  const [shown, setShown] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => setShown(false), HINTS_MS);
    return () => clearTimeout(timer);
  }, []);

  const hints = [
    { combo: keys.milkNext, label: t("milk.hints.next") },
    { combo: keys.milkBack, label: t("milk.hints.back") },
    { combo: keys.milkHold, label: t("milk.hints.hold") },
    { combo: keys.milkBlock, label: t("milk.hints.block") },
    {
      combo: { code: "Escape", mod: false, shift: false, alt: false },
      label: t("milk.hints.exit"),
    },
  ].filter((hint) => hint.combo);

  return (
    <div
      data-testid="milk-hints"
      aria-hidden={!shown}
      className={`absolute inset-x-0 bottom-12 flex justify-center pointer-events-none transition-opacity duration-700 ${shown ? "opacity-100" : "opacity-0"}`}
    >
      <div className="flex items-center gap-6 px-6 py-3 rounded-full bg-black/60 text-[14px] text-white/85">
        {hints.map(({ combo, label }) => (
          <span key={label} className="flex items-center gap-2">
            <kbd className="px-2 py-0.5 rounded-md bg-white/15 font-sans font-semibold text-white">
              {formatCombo(combo)}
            </kbd>
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Fullscreen, no cursor, Escape to leave. Mounted only during a takeover. */
function MilkTakeover() {
  const setTakeover = useSetAtom(milkTakeoverAtom);
  const preset = useAtomValue(milkPresetAtom);
  const [pointer, setPointer] = useState(true);

  useEscapeDismiss(true, () => setTakeover(false), DISMISS_PRIORITY.overlay);

  useEffect(() => {
    const appWindow = getCurrentWindow();
    let wasFullscreen = false;
    let left = false;
    appWindow
      .isFullscreen()
      .then((on) => {
        wasFullscreen = on;
        if (!left && !on) return appWindow.setFullscreen(true);
      })
      .catch(() => {});
    return () => {
      left = true;
      if (!wasFullscreen) appWindow.setFullscreen(false).catch(() => {});
    };
  }, []);

  useEffect(() => {
    let timer = setTimeout(() => setPointer(false), CURSOR_HIDE_MS);
    const onMove = () => {
      setPointer(true);
      clearTimeout(timer);
      timer = setTimeout(() => setPointer(false), CURSOR_HIDE_MS);
    };
    window.addEventListener("mousemove", onMove);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("mousemove", onMove);
    };
  }, []);

  return (
    <div
      data-testid="milk-takeover"
      onDoubleClick={() => setTakeover(false)}
      className={`absolute inset-0 z-[9999] ${pointer ? "cursor-default" : "cursor-none"}`}
    >
      {preset && (
        <div
          className={`absolute left-6 bottom-5 text-[12px] text-white/70 [text-shadow:0_1px_3px_#000] transition-opacity duration-500 ${pointer ? "opacity-100" : "opacity-0"}`}
        >
          {preset}
        </div>
      )}
      <KeyHints />
    </div>
  );
}

/** The visualizer, behind the interface or over all of it. One canvas serves
 *  both, so switching between them doesn't restart the picture. */
export default function MilkLayer() {
  const visible = useAtomValue(milkVisibleAtom);
  const takeover = useAtomValue(milkTakeoverAtom);
  if (!visible) return null;
  return (
    <>
      <MilkCanvas takeover={takeover} />
      {takeover && <MilkTakeover />}
    </>
  );
}
