import path from 'node:path'
import { defineConfig } from 'vite'
import type { PreviewServer, ViteDevServer } from 'vite'
import react from '@vitejs/plugin-react'
import { attachTop8RenderApi } from './server/top8ApiMiddleware.ts'
import { attachLocalApis, type LocalApiDirs } from './server/localApi.ts'

const dirs: LocalApiDirs = {
  cacheDir: path.resolve('.sha-cache'),
  userAssetsDir: path.resolve('public/user-assets'),
  savesDir: path.resolve('saves'),
}

function attachDevApis(server: ViteDevServer | PreviewServer) {
  attachLocalApis(server, dirs)
  attachTop8RenderApi(server, 5173)
}

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'tournament-import-apis',
      configureServer: attachDevApis,
      configurePreviewServer: attachDevApis,
    },
  ],
  resolve: {
    extensions: ['.mjs', '.mts', '.ts', '.tsx', '.js', '.jsx', '.json'],
  },
  server: {
    port: 5173,
    proxy: {
      '/api/startgg': {
        target: 'https://api.start.gg',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/startgg/, '/gql/alpha'),
      },
      '/api/challonge': {
        target: 'https://api.challonge.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/challonge/, ''),
      },
    },
  },
})
