// The menu's wave, shared with the story canvas: WaveMenu writes where its edge is every frame,
// the Compositor bends the picture just ahead of it (like water ahead of a breaking wave).
// Units: viewport heights (x, y from the top left), so it does not care about the DPR.
export const waveState = { on: 0, x: 0, y: 0, R: 0, amp: 0, t: 0, band: 0 };
