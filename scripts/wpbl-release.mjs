import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { validateSnapshot } from './wpbl-validation.mjs'

export const sha = bytes => createHash('sha256').update(bytes).digest('hex')
export const parts = ['schedule', 'leaders', 'players', 'manifest']

// Pin automatic updates to the frontend that was explicitly released.
// Never take asset paths, filenames or a new page shell from a data refresh.
export async function templateVersion() {
  const files = (await readdir('src', { recursive: true }))
    .filter(name => /\.(tsx?|json|css)$/.test(name)).map(name => 'src/' + name)
  files.push('package-lock.json', 'index.html', 'scripts/build-static-routes.mjs',
    'scripts/render.tsx', 'scripts/prerender.mjs', 'scripts/wpbl-release.mjs')
  const hash = createHash('sha256')
  for (const file of files.sort()) hash.update(file).update(await readFile(file))
  return hash.digest('hex')
}

export async function prepareSnapshot(dist) {
  const dir = resolve(dist, 'data/wpbl')
  const bytes = await readFile(process.env.WPBL_BUILD_SNAPSHOT || resolve(dir, 'snapshot.json'))
  const snapshot = JSON.parse(bytes)
  validateSnapshot(snapshot)
  if (!snapshot.periods?.regular || !snapshot.periods?.postseason) throw Error('Missing WPBL periods')
  await writeFile(resolve(dir, 'snapshot.json'), bytes)
  for (const part of parts) await writeFile(resolve(dir, part + '.json'), JSON.stringify(snapshot[part], null, 2) + '\n')
  return { snapshot, digest: sha(bytes) }
}

export async function packRelease(dist) {
  const manifest = JSON.parse(await readFile(resolve(dist, 'data/wpbl/routes.json')))
  const snapshot = await readFile(resolve(dist, 'data/wpbl/snapshot.json'), 'utf8')
  const digest = sha(snapshot)
  const pages = {}
  for (const { path, html, md } of manifest.routes) {
    const source = await readFile(resolve(dist, html), 'utf8')
    const main = source.match(/<main id="main"[^>]*>[\s\S]*?<\/main>/)?.[0]
    const markdown = await readFile(resolve(dist, md), 'utf8')
    if (!main?.includes(`data-snapshot="${digest}"`) || !markdown.includes(`wpbl-snapshot: ${digest}`)) {
      throw Error('Mixed WPBL version at ' + path)
    }
    pages[path] = { main, markdown }
  }
  return gzipSync(JSON.stringify({ version: manifest.version, digest, snapshot, pages }))
}
