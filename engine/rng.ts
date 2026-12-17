// Seeded PRNG + shuffle, bit-for-bit the simulator's mulberry32 variant and Fisher–Yates.
export function random(seed: number): { value: number; seed: number } {
  let r = (seed + 0x6d2b79f5) | 0;
  r = Math.imul(r ^ (r >>> 15), 1 | r);
  r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
  return { value: ((r ^ (r >>> 14)) >>> 0) / 0x100000000, seed: r };
}

export function shuffle<T>(items: readonly T[], seed: number): { items: T[]; seed: number } {
  const out = [...items];
  let s = seed;
  for (let i = out.length - 1; i > 0; i -= 1) {
    const r = random(s);
    s = r.seed;
    const j = Math.floor(r.value * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return { items: out, seed: s };
}
