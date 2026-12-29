/**
 * Deals presets like a shuffled deck: every allowed preset is shown once before
 * any repeats, and a reshuffle never opens with the one that just played.
 */
export class PresetDeck {
  private queue: string[] = [];
  private last: string | null = null;

  constructor(
    private readonly names: readonly string[],
    private readonly random: () => number = Math.random,
  ) {}

  /** The next preset not in `blocked`; null only when there are none at all.
   *  With everything blocked it ignores the list, rather than showing nothing. */
  next(blocked: readonly string[]): string | null {
    const banned = new Set(blocked);
    let allowed = this.names.filter((n) => !banned.has(n));
    if (allowed.length === 0) {
      banned.clear();
      allowed = [...this.names];
    }
    this.queue = this.queue.filter((n) => !banned.has(n));
    if (this.queue.length === 0) this.queue = this.shuffle(allowed);
    this.last = this.queue.shift() ?? null;
    return this.last;
  }

  private shuffle(names: string[]): string[] {
    const deck = [...names];
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    if (deck.length > 1 && deck[0] === this.last) deck.push(deck.shift()!);
    return deck;
  }
}
