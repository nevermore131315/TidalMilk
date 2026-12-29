const HISTORY_LIMIT = 100;

/**
 * Deals presets like a shuffled deck: every allowed preset is shown once before
 * any repeats, and a reshuffle never opens with the one that just played.
 * Keeps a history: after going back, `next` retraces it before dealing again.
 */
export class PresetDeck {
  private queue: string[] = [];
  private last: string | null = null;
  private past: string[] = [];
  private future: string[] = [];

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
    if (this.last !== null)
      this.past = [...this.past, this.last].slice(-HISTORY_LIMIT);
    this.future = this.future.filter((n) => !banned.has(n));
    const undone = this.future.pop();
    if (undone !== undefined) return (this.last = undone);
    this.queue = this.queue.filter((n) => !banned.has(n));
    if (this.queue.length === 0) this.queue = this.shuffle(allowed);
    this.last = this.queue.shift() ?? null;
    return this.last;
  }

  /** The preset shown before this one, skipping any blocked since; null, and
   *  no change, when there is nothing to go back to. */
  back(blocked: readonly string[]): string | null {
    const past = this.past.filter((n) => !blocked.includes(n));
    const previous = past.pop();
    if (previous === undefined) return null;
    if (this.last !== null) this.future.push(this.last);
    this.past = past;
    this.last = previous;
    return previous;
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
