import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import viteCompression from 'vite-plugin-compression'
import { imagetools } from 'vite-imagetools'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    imagetools(), // Responsive image generation
    // Gzip compression
    viteCompression({
      algorithm: 'gzip',
      ext: '.gz',
      threshold: 1024, // Only compress files > 1KB
    }),
    // Brotli compression (better compression ratio)
    viteCompression({
      algorithm: 'brotliCompress',
      ext: '.br',
      threshold: 1024,
    }),
    // 3D models / binary buffers: Cloudflare does not compress model/gltf-binary or
    // application/octet-stream, so they get a .br twin that worker/index.js serves itself
    // (meshopt data is made to be brotli'd: multi-head.glb 783 -> ~527 KB). Not the head dots:
    // shuffled int16 does not compress, and they are fetched by Range (headAsset.js)
    viteCompression({
      algorithm: 'brotliCompress',
      ext: '.br',
      threshold: 1024,
      filter: (file) => /\.(glb|gltf|bin)$/i.test(file) && !/multi-head-dots/i.test(file),
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom'],
          'framer-motion': ['framer-motion'],
          'utils': ['gsap'],
          'three': ['three', '@react-three/fiber']
        }
      }
    }
  }
})
