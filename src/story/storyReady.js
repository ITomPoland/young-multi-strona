// Readiness milestones for the preloader so ALL heavy 3D initialization (World, Tower,
// Studio GPGPU particles + head GLB, TvRoom glTFs, shader compilation, texture uploads,
// hero typography, and hero video first frame) finishes BEHIND the closed preloader blinds
// instead of stuttering the reveal and first 3-4 seconds of the hero.

function deferred() {
  let resolve;
  const promise = new Promise((r) => {
    resolve = r;
  });
  let done = false;
  return {
    promise,
    isDone: () => done,
    mark() {
      if (done) return;
      done = true;
      resolve();
    }
  };
}

const world = deferred(); // hero empty-room + release cover textures
const studioWarm = deferred(); // World + Tower + Studio + Dust shaders compiled & textures uploaded
const tvWarm = deferred(); // TvRoom glTF models/textures loaded, compiled & drawn off-screen
const heroType = deferred(); // YOUNG MULTI typography canvas drawn with loaded fonts
const heroVideo = deferred(); // hero-stacked.mp4 first frame decoded (or fallback)

export const markStoryReady = () => world.mark();
export const markStoryWarm = () => studioWarm.mark();
export const markTvWarm = () => tvWarm.mark();
export const markHeroTypeReady = () => heroType.mark();
export const markHeroVideoReady = () => heroVideo.mark();

// Waits for the hero world (fallback-safe cap)
export function whenStoryReady(timeoutMs = 4000) {
  return Promise.race([world.promise, new Promise((resolve) => setTimeout(resolve, timeoutMs))]);
}

// Weighted 0..1 progress of real startup work for the preloader counter
export function getLoadProgress() {
  return (
    (world.isDone() ? 0.15 : 0) +
    (heroType.isDone() ? 0.15 : 0) +
    (heroVideo.isDone() ? 0.15 : 0) +
    (studioWarm.isDone() ? 0.35 : 0) +
    (tvWarm.isDone() ? 0.20 : 0)
  );
}

// Resolves once every heavy scene & asset is compiled/uploaded on the GPU (or `timeoutMs` cap)
export function whenAppReady(timeoutMs = 7000) {
  // Video gets its own shorter cap so a browser that defers autoplay video never stalls preloader
  const videoOrTimeout = Promise.race([
    heroVideo.promise,
    new Promise((resolve) => setTimeout(resolve, 2500))
  ]);
  const all = Promise.all([
    world.promise,
    studioWarm.promise,
    tvWarm.promise,
    heroType.promise,
    videoOrTimeout
  ]);
  return Promise.race([all, new Promise((resolve) => setTimeout(resolve, timeoutMs))]);
}
