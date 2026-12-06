import * as THREE from 'three';

// Detect whether HalfFloatType render targets are actually renderable on this WebGL context,
// falling back safely to UnsignedByteType on GPUs/drivers without color_buffer_half_float.
export function detectHdrFboType(gl) {
  const isWebGL2 = gl.capabilities.isWebGL2;
  if (isWebGL2) {
    if (gl.extensions.has('EXT_color_buffer_float') || gl.extensions.has('EXT_color_buffer_half_float')) {
      return THREE.HalfFloatType;
    }
    return THREE.UnsignedByteType;
  }
  if (gl.extensions.has('OES_texture_half_float') && gl.extensions.has('EXT_color_buffer_half_float')) {
    return THREE.HalfFloatType;
  }
  return THREE.UnsignedByteType;
}
