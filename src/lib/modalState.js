// Lightweight modal coordination between top-level WaveMenu and Story AlbumScene.
// Ensures only one dialog holds aria-modal="true" and keyboard focus at a time,
// and lets navigation from WaveMenu/Header cleanly close an open AlbumScene.

let menuOpen = false;
const menuListeners = new Set();
const closeAlbumListeners = new Set();

export function isMenuModalOpen() {
  return menuOpen;
}

export function setMenuModalOpen(open) {
  const next = Boolean(open);
  if (menuOpen === next) return;
  menuOpen = next;
  menuListeners.forEach((fn) => fn(next));
}

export function subscribeMenuModal(fn) {
  menuListeners.add(fn);
  return () => menuListeners.delete(fn);
}

export function requestCloseAlbum() {
  closeAlbumListeners.forEach((fn) => fn());
}

export function subscribeCloseAlbum(fn) {
  closeAlbumListeners.add(fn);
  return () => closeAlbumListeners.delete(fn);
}
