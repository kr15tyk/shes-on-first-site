import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { packRelease, sha } from './wpbl-release.mjs'
import { verifyPages } from './verify-wpbl-pages.mjs'
import assert from 'node:assert/strict'

const result = await verifyPages()
if (process.env.WPBL_BUILD_SNAPSHOT) {
  assert.equal(result.digest, sha(await readFile(process.env.WPBL_BUILD_SNAPSHOT)))
}
const release = await packRelease('dist')
assert.ok(release.length <= 2_000_000, 'Release exceeds Hostinger download limit')
await mkdir('artifacts/wpbl', { recursive: true })
await writeFile('artifacts/wpbl/release.json.gz', release)
console.log('Verified HTML, Markdown and JSON', result)
