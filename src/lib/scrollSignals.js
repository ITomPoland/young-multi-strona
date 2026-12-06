// What the scroll is doing beyond its position, for whoever needs to know without asking Lenis
// (the sound design follows it: src/audio/scrollDriver.js). Plain mutable state, no events.
//   snapping: SmoothScroll is finishing an interrupted transition by itself
//   snapTo:   where that snap lands (story-vh), null when not snapping
export const scrollSignals = { snapping: false, snapTo: null };
