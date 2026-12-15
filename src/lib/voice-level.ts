/**
 * Shared voice amplitude (0..1), read by the character every animation frame.
 * Kept outside React state on purpose: it changes ~60 times per second and
 * re-rendering on each change would be wasteful.
 */
let target = 0;
let shape = 0.5; // 0 = round "o/u", 1 = wide "e/i"

export const voiceLevel = {
  set(value: number) {
    target = Math.max(0, Math.min(1, value));
  },
  get() {
    return target;
  },
  /** Mouth shape hint, so lips look like they form vowels */
  setShape(value: number) {
    shape = Math.max(0, Math.min(1, value));
  },
  getShape() {
    return shape;
  },
};

/**
 * Fakes a talking envelope while text is spoken or streamed: call `pulse()` on
 * each word, the level then decays. Returns a stop function.
 */
export function startTalkingEnvelope() {
  let raf = 0;
  let energy = 0.6;
  let t = 0;
  const tick = () => {
    t += 1;
    energy = Math.max(0.35, energy * 0.97);
    // ~5 syllables per second, like real speech, scaled by the word energy
    const syllable = Math.max(0, Math.sin(t * 0.52));
    voiceLevel.set(0.05 + syllable * 0.75 * energy);
    // vowels change from syllable to syllable: round (o/u) <-> wide (e/i)
    voiceLevel.setShape(0.5 + 0.5 * Math.sin(t * 0.17 + Math.floor(t / 11) * 1.9));
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return {
    pulse() {
      energy = Math.min(1, energy + 0.55);
    },
    stop() {
      cancelAnimationFrame(raf);
      voiceLevel.set(0);
    },
  };
}
