// STARFALL REACH — seeded randomness.
// One job: deterministic numbers. Same seed, same Reach: same sites,
// same rocks, same starfield, same flare clock. Nothing here touches
// the DOM, so the self-test can import it in plain Node.

export function makeRng(seed) {
  // mulberry32 — small, fast, and good enough for a game world.
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(text) {
  // FNV-1a over the seed string, so "?seed=7" and "?seed=kestrel" both work.
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function range(rng, low, high) {
  return low + rng() * (high - low);
}

export function pick(rng, list) {
  return list[Math.floor(rng() * list.length)];
}

export function jitter(rng, amount) {
  return (rng() * 2 - 1) * amount;
}
