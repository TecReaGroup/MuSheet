/** Reproducible randomness for property and simulation tests: a failing seed replays exactly (mulberry32). */
export function seededRandom(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    between: (min: number, max: number) => min + next() * (max - min),
    integer: (min: number, max: number) => Math.floor(min + next() * (max - min + 1)),
    pick: <T>(items: readonly T[]) => items[Math.floor(next() * items.length)]!,
  };
}

export type SeededRandom = ReturnType<typeof seededRandom>;

/** Seeds for a property run; TEST_SEED replays one failing case. */
export function testSeeds(count: number) {
  const fixed = process.env.TEST_SEED;
  return fixed ? [Number(fixed)] : Array.from({ length: count }, (_, index) => index + 1);
}
