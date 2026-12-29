import { describe, expect, it } from "vitest";
import { PresetDeck } from "./presetDeck";

const NAMES = ["a", "b", "c", "d", "e"];
const deal = (deck: PresetDeck, n: number, blocked: string[] = []) =>
  Array.from({ length: n }, () => deck.next(blocked));

describe("PresetDeck", () => {
  it("shows every preset once before repeating any", () => {
    const deck = new PresetDeck(NAMES);
    expect(new Set(deal(deck, 5))).toEqual(new Set(NAMES));
    expect(new Set(deal(deck, 5))).toEqual(new Set(NAMES));
  });

  it("never plays the same preset twice in a row", () => {
    for (let run = 0; run < 50; run++) {
      const dealt = deal(new PresetDeck(NAMES), 40);
      for (let i = 1; i < dealt.length; i++)
        expect(dealt[i]).not.toBe(dealt[i - 1]);
    }
  });

  it("drops a preset blocked while it was still in the deck", () => {
    const deck = new PresetDeck(NAMES);
    deck.next([]);
    expect(deal(deck, 30, ["b", "c"])).not.toContain("b");
    expect(deal(deck, 30, ["b", "c"])).not.toContain("c");
  });

  it("still plays something when everything is blocked", () => {
    expect(NAMES).toContain(new PresetDeck(NAMES).next(NAMES));
  });

  it("copes with one preset and with none", () => {
    expect(deal(new PresetDeck(["a"]), 2)).toEqual(["a", "a"]);
    expect(new PresetDeck([]).next([])).toBeNull();
  });
});
