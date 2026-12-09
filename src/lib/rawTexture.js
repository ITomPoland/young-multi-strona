import * as THREE from 'three';

// Pictures for the story's textures, decoded OFF the main thread.
//
// Every picture in the story is sampled raw (colorSpace = NoColorSpace), so three uploads an
// <img> with UNPACK_COLORSPACE_CONVERSION = NONE: the browser cannot reuse the decoded copy it
// shows on screen and decodes the JPEG / WebP again, synchronously, inside the frame that first
// draws it (the head's 2000 px portrait, the clinic's room, the TV room: 100-330 ms stalls right
// after PLAY, while the hero runs). createImageBitmap decodes in the background, already raw
// (colorSpaceConversion: 'none') and already flipped if asked, so the upload is a plain copy.
//
// flipY has to be decided at load time (an ImageBitmap ignores texture.flipY): pass it here and
// do not change texture.flipY afterwards. Browsers whose createImageBitmap misses the options
// (Safari < 17, Firefox < 98) fall back to a plain <img> texture with texture.flipY set.

const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
const safari = /^((?!chrome|android).)*safari/i.test(ua);
const safariVer = safari ? parseInt((ua.match(/Version\/(\d+)/) || [])[1] || '-1', 10) : -1;
const firefox = ua.includes('Firefox');
const firefoxVer = firefox ? parseInt((ua.match(/Firefox\/(\d+)/) || [])[1] || '-1', 10) : -1;

export const BITMAP_OK =
  typeof createImageBitmap !== 'undefined' && !(safari && safariVer < 17) && !(firefox && firefoxVer < 98);

const loaders = {};
function bitmapLoader(flipY) {
  const key = flipY ? 'flip' : 'keep';
  if (!loaders[key]) {
    const l = new THREE.ImageBitmapLoader();
    l.setOptions(flipY ? { imageOrientation: 'flipY', premultiplyAlpha: 'none' } : { premultiplyAlpha: 'none' });
    loaders[key] = l;
  }
  return loaders[key];
}

// resolves to a THREE.Texture (raw colour), or null if the picture is missing
export function loadRawTexture(url, { flipY = true } = {}) {
  if (!BITMAP_OK) {
    return new Promise((resolve) => {
      new THREE.TextureLoader().load(
        url,
        (t) => {
          t.colorSpace = THREE.NoColorSpace;
          t.flipY = flipY;
          resolve(t);
        },
        undefined,
        () => resolve(null)
      );
    });
  }
  return bitmapLoader(flipY)
    .loadAsync(url)
    .then((bitmap) => {
      const t = new THREE.Texture(bitmap);
      t.colorSpace = THREE.NoColorSpace;
      t.flipY = false; // (baked into the bitmap)
      t.needsUpdate = true;
      return t;
    })
    .catch(() => null);
}

// for r3f's useLoader (Suspense): useLoader(RawTextureLoader, url | urls)
export class RawTextureLoader extends THREE.Loader {
  load(url, onLoad, onProgress, onError) {
    loadRawTexture(this.manager.resolveURL(url)).then((t) => {
      if (t) onLoad?.(t);
      else onError?.(new Error(`texture not found: ${url}`));
    });
  }
}
