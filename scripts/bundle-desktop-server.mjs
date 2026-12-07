import * as esbuild from 'esbuild'

await esbuild.build({
  entryPoints: ['server/createAppServer.ts'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  outfile: 'electron/server-bundle.cjs',
  target: 'node20',
  external: ['electron', 'playwright'],
  logLevel: 'info',
})
