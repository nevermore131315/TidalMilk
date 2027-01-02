import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  setFullscreen: vi.fn(() => Promise.resolve()),
  isFullscreen: vi.fn(() => Promise.resolve(false)),
  loadPreset: vi.fn(),
  render: vi.fn(),
  createVisualizer: vi.fn(),
}));
vi.mock("@tauri-apps/api/core", () => ({ invoke: mocks.invoke }));
vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    setFullscreen: mocks.setFullscreen,
    isFullscreen: mocks.isFullscreen,
  }),
}));
vi.mock("butterchurn", () => ({
  default: { createVisualizer: mocks.createVisualizer },
}));
vi.mock("butterchurn-presets", () => ({
  default: { getPresets: () => ({ one: {}, two: {}, three: {} }) },
}));

import MilkLayer from "./MilkLayer";
import {
  milkBackAtom,
  milkBackgroundAtom,
  milkHoldAtom,
  milkPresetAtom,
  milkSkipAtom,
  milkTakeoverAtom,
} from "../atoms/visualizer";
import { DEFAULT_BINDINGS, shortcutsAtom } from "../lib/shortcuts";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.isFullscreen.mockResolvedValue(false);
  const frame = new Uint8Array(2048).fill(200, 0, 1024).fill(100, 1024);
  mocks.invoke.mockResolvedValue(frame.buffer);
  mocks.createVisualizer.mockReturnValue({
    loadPreset: mocks.loadPreset,
    render: mocks.render,
    setRendererSize: vi.fn(),
  });
});
afterEach(cleanup);

function show() {
  const store = createStore();
  store.set(milkBackgroundAtom, false);
  render(
    <Provider store={store}>
      <MilkLayer />
    </Provider>,
  );
  return store;
}

it("draws nothing and asks for no audio while off", () => {
  show();
  expect(screen.queryByTestId("milk-canvas")).toBeNull();
  expect(mocks.invoke).not.toHaveBeenCalled();
});

it("feeds the player's own samples to the visualizer, without an AudioContext", async () => {
  const store = show();
  act(() => store.set(milkBackgroundAtom, true));
  await waitFor(() => {
    const levels = mocks.render.mock.lastCall?.[0].audioLevels;
    expect(levels?.timeByteArrayL[0]).toBe(200);
    expect(levels?.timeByteArrayR[0]).toBe(100);
    expect(levels?.timeByteArray[0]).toBe(150);
  });
  expect(mocks.createVisualizer.mock.calls[0][0]).toBeNull();
  expect(mocks.setFullscreen).not.toHaveBeenCalled();
});

it("changes the visual on request", async () => {
  const store = show();
  act(() => store.set(milkBackgroundAtom, true));
  await waitFor(() => expect(store.get(milkPresetAtom)).not.toBeNull());
  const before = store.get(milkPresetAtom);
  act(() => store.set(milkSkipAtom, (n) => n + 1));
  expect(store.get(milkPresetAtom)).not.toBe(before);
});

it("goes back to the visual before, and stays put when there is none", async () => {
  const store = show();
  act(() => store.set(milkBackgroundAtom, true));
  await waitFor(() => expect(store.get(milkPresetAtom)).not.toBeNull());
  const first = store.get(milkPresetAtom);
  act(() => store.set(milkSkipAtom, (n) => n + 1));
  act(() => store.set(milkBackAtom, (n) => n + 1));
  expect(store.get(milkPresetAtom)).toBe(first);
  act(() => store.set(milkBackAtom, (n) => n + 1));
  expect(store.get(milkPresetAtom)).toBe(first);
  expect(mocks.loadPreset).toHaveBeenCalledTimes(3);
});

it("goes fullscreen for a takeover, and Escape puts everything back", async () => {
  const store = show();
  act(() => store.set(milkBackgroundAtom, true));
  await waitFor(() => expect(mocks.createVisualizer).toHaveBeenCalled());
  act(() => store.set(milkTakeoverAtom, true));
  await waitFor(() => expect(mocks.setFullscreen).toHaveBeenCalledWith(true));
  act(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  });
  expect(store.get(milkTakeoverAtom)).toBe(false);
  expect(mocks.setFullscreen).toHaveBeenLastCalledWith(false);
  // Same picture carries on behind the interface.
  expect(screen.getByTestId("milk-canvas")).toBeTruthy();
  expect(mocks.createVisualizer).toHaveBeenCalledTimes(1);
});

it("leaves a window that was already fullscreen the way it was", async () => {
  mocks.isFullscreen.mockResolvedValue(true);
  const store = show();
  act(() => store.set(milkTakeoverAtom, true));
  await waitFor(() => expect(mocks.isFullscreen).toHaveBeenCalled());
  await act(async () => {});
  act(() => store.set(milkTakeoverAtom, false));
  expect(mocks.setFullscreen).not.toHaveBeenCalled();
  expect(screen.queryByTestId("milk-canvas")).toBeNull();
});

it("stays on a held visual, still changes on request, and gives a released one its full time", async () => {
  let clock = 1_000;
  const now = vi.spyOn(performance, "now").mockImplementation(() => clock);
  const frames = async () => {
    const drawn = mocks.render.mock.calls.length;
    await waitFor(() =>
      expect(mocks.render.mock.calls.length).toBeGreaterThan(drawn + 2),
    );
  };
  try {
    const store = show();
    act(() => store.set(milkBackgroundAtom, true));
    await waitFor(() => expect(store.get(milkPresetAtom)).not.toBeNull());
    act(() => store.set(milkHoldAtom, true));
    clock += 60_000;
    await frames();
    expect(mocks.loadPreset).toHaveBeenCalledTimes(1);

    act(() => store.set(milkSkipAtom, (n) => n + 1));
    expect(mocks.loadPreset).toHaveBeenCalledTimes(2);
    clock += 60_000;
    await frames();
    expect(mocks.loadPreset).toHaveBeenCalledTimes(2);

    act(() => store.set(milkHoldAtom, false));
    await frames();
    expect(mocks.loadPreset).toHaveBeenCalledTimes(2);
    clock += 31_000;
    await frames();
    expect(mocks.loadPreset).toHaveBeenCalledTimes(3);

    act(() => store.set(milkHoldAtom, true));
    act(() => store.set(milkBackgroundAtom, false));
    expect(store.get(milkHoldAtom)).toBe(false);
  } finally {
    now.mockRestore();
  }
});

it("shows the keys as they are bound when a takeover starts, then fades them", async () => {
  vi.useFakeTimers();
  try {
    const store = show();
    store.set(shortcutsAtom, {
      ...DEFAULT_BINDINGS,
      milkNext: { code: "KeyJ", mod: false, shift: false, alt: false },
      milkBlock: null,
    });
    act(() => store.set(milkTakeoverAtom, true));
    const hints = screen.getByTestId("milk-hints");
    expect(hints.textContent).toBe("JNextBBackHHoldEscExit");
    act(() => void vi.advanceTimersByTime(3_900));
    expect(hints.className).toContain("opacity-100");
    act(() => void vi.advanceTimersByTime(200));
    expect(hints.className).toContain("opacity-0");
  } finally {
    vi.useRealTimers();
    localStorage.clear();
  }
});
