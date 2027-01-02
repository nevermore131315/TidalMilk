import { atom } from "jotai";
import { atomWithStorage } from "jotai/utils";

/** The visualizer plays behind the interface. Remembered between launches. */
export const milkBackgroundAtom = atomWithStorage(
  "tidalmilk.background.v1",
  false,
);

/** The visualizer covers everything, fullscreen. Never survives a restart. */
export const milkTakeoverAtom = atom(false);

/** Anything to draw at all. */
export const milkVisibleAtom = atom(
  (get) => get(milkBackgroundAtom) || get(milkTakeoverAtom),
);

/** Presets the user never wants to see again, by name. */
export const milkBlockedAtom = atomWithStorage<string[]>(
  "tidalmilk.blocked.v1",
  [],
);

/** Bumped to ask the running visualizer for another preset. */
export const milkSkipAtom = atom(0);

/** Bumped to ask the running visualizer for the preset before this one. */
export const milkBackAtom = atom(0);

/** Stay on the visual on screen. Ends with the visualizer. */
export const milkHoldAtom = atom(false);

/** Name of the preset on screen, or null when the visualizer is off. */
export const milkPresetAtom = atom<string | null>(null);
