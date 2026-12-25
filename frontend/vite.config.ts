import { readFileSync } from "node:fs"
import path from "path"
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/**
 * D2 bundles ELK (EPL-2.0), Dagre and others, whose notices must ship with the app.
 * `build.license` covers the packages themselves, but not what D2 has inside. The
 * MPL and the EPL also ask to say where the source code of the bundled version is.
 */
function d2Notices(): Plugin {
  return {
    name: 'd2-notices',
    apply: 'build',
    generateBundle() {
      const readD2File = (name: string) => readFileSync(path.resolve(__dirname, 'node_modules/@d2lang/d2', name), 'utf8')
      const { version } = JSON.parse(readD2File('package.json'))
      const sourceOffer = `This app includes these programs in compiled form, unmodified. Their source code is
available free of charge:

- D2 (npm package @d2lang/d2 ${version}), under the Mozilla Public License 2.0:
  https://github.com/d2lang/d2
  The exact commit is under "Provenance" at https://www.npmjs.com/package/@d2lang/d2/v/${version}
- elk-go, the port of the Eclipse Layout Kernel (ELK) inside D2, under the Eclipse
  Public License 2.0: https://github.com/d2lang/elk-go
  The go.mod file of that D2 commit gives the exact version.

`
      const source = sourceOffer + readD2File('THIRD_PARTY_NOTICES.txt')
      this.emitFile({ type: 'asset', fileName: 'licenses/d2-third-party-notices.txt', source })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), d2Notices()],
  build: {
    license: { fileName: 'licenses/licenses.md' },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    proxy: {
      '/api': {
        target: process.env.API_URL || 'http://localhost:8000',
        changeOrigin: true,
        secure: false,
      },
      '/media': {
        target: process.env.API_URL || 'http://localhost:8000',
        changeOrigin: true,
        secure: false,
      },
    },
  },
})
