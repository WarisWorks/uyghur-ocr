// Thinking Orbs: an animated thinking/agent orb.
//
// Hand-tuned canvas animations, each a distinct state:
//   working · searching · solving · listening · composing · shaping (and more)
// Tuned size presets: 64 (chat-avatar scale), 32 and 20 (inline-text scale).
//
// Theme-aware: `theme="auto"` (default) resolves from a `data-theme` / `dark`
// class on any ancestor, else `prefers-color-scheme`; `dark` / `light` pin the
// palette. This app passes its own theme explicitly.
//
// Source & playground: https://orbs.jakubantalik.com
import { ThinkingOrb } from 'thinking-orbs';

export { ThinkingOrb } from 'thinking-orbs';

export default ThinkingOrb;
