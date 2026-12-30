export type Rng = () => number;

/** Seeded mulberry32 generator returning floats in [0, 1). Same seed, same sequence. */
export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * An independent stream for one decision. Each pick gets its own, so skipping an offer or
 * changing the speed never shifts what happens later in the draft.
 */
export function createRngFor(seed: number, stream: 'pick' | 'offer', index: number): Rng {
  const salt = stream === 'pick' ? 0x9e3779b1 : 0x85ebca77;
  return createRng((Math.imul(seed ^ salt, 0xc2b2ae35) ^ Math.imul(index, 0x27d4eb2f)) >>> 0);
}
