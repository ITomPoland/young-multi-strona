import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import viteCompression from 'vite-plugin-compression'
import { imagetools } from 'vite-imagetools'

// dev only: ?perf on a phone posts its frame-rate read-out here once a second (PerfHud.jsx);
// it is printed in the dev server's log, to read a phone's numbers on the computer
function perfBeacon() {
  return {
    name: 'perf-beacon',
    configureServer(server) {
      server.middlewares.use('/__perf', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405
          res.end()
          return
        }
        let body = ''
        req.on('data', (c) => {
          body += c
          if (body.length > 8192) req.destroy()
        })
        req.on('end', () => {
          try {
            const d = JSON.parse(body)
            const who = (req.socket.remoteAddress || '').replace(/^::ffff:/, '')
            if (d.kind === 'tick') {
              console.log(`[perf ${who}] ${String(d.fps).padStart(3)} fps  worst ${String(d.worst).padStart(4)} ms  >50ms ${d.over50}  >100ms ${d.over100}  res ${d.dpr}x  glow ${d.glow}  ${d.ch} vh ${d.vh}`)
            } else if (d.kind === 'loaf') {
              console.log(`[loaf ${who}] ${d.n} long frames${d.touch ? ' (finger down)' : ''}: script ${d.script} ms, layout ${d.layout} ms, render ${d.render} ms`)
              for (const line of d.top || []) console.log(`[loaf ${who}]    ${line}`)
            } else if (d.kind === 'bench') {
              console.log(`[bench ${who}] ${d.msg}`)
            } else {
              const { kind, ...rest } = d
              console.log(`[perf ${who}] ${kind}: ${JSON.stringify(rest)}`)
            }
          } catch {
            /* not ours */
          }
          res.statusCode = 204
          res.end()
        })
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    perfBeacon(),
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
