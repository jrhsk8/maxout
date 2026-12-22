/** The search behind every "where can this piece go". */

export interface TraversalConfig<S> {
  key(state: S): number;
  accepts(state: S): boolean;
  neighbors(state: S, visit: (next: S) => void): void;
  stopAt?(state: S): boolean;
}

export function traverse<S>(
  seeds: Iterable<S>,
  config: TraversalConfig<S>,
): { visited: S[]; stopped: boolean } {
  const seen = new Set<number>();
  const queue: S[] = [];
  const visit = (s: S): void => {
    if (!config.accepts(s)) return;
    const k = config.key(s);
    if (seen.has(k)) return;
    seen.add(k);
    queue.push(s);
  };
  for (const s of seeds) visit(s);
  for (let i = 0; i < queue.length; i++) {
    const s = queue[i];
    if (config.stopAt?.(s)) return { visited: queue, stopped: true };
    config.neighbors(s, visit);
  }
  return { visited: queue, stopped: false };
}
