import test from 'node:test'
import assert from 'node:assert/strict'
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { gzipSync, gunzipSync } from 'node:zlib'
import { verifyPages } from '../scripts/verify-wpbl-pages.mjs'
import { packRelease, sha } from '../scripts/wpbl-release.mjs'

test('all 60 profiles, schedule, home and four leaderboards match the built snapshot', async () => {
  const verified = await verifyPages()
  assert.equal(verified.profiles, 60)
  assert.equal(verified.pages, 67)
  const boards = JSON.parse(await readFile('src/data/leaderboards.json'))
  const hub = await readFile('dist/markdown/leaders.md', 'utf8')
  const sitemap = await readFile('dist/sitemap.xml', 'utf8')
  const resources = await readFile('dist/llms.txt', 'utf8')
  for (const { path } of boards) {
    for (const text of [hub, sitemap, resources]) assert.ok(text.includes('https://shesonfirst.com' + path), path)
  }
})

test('a correction moves every format together and rejected updates retain the active release', async t => {
  const root = await mkdtemp(resolve(tmpdir(), 'wpbl-sync-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const host = resolve(root, 'host')
  const dir = host + '/data/wpbl'
  await mkdir(dir, { recursive: true })
  const manifest = JSON.parse(await readFile('dist/data/wpbl/routes.json'))
  for (const file of ['sitemap.xml', 'data/wpbl/routes.json', 'data/wpbl/snapshot.json', ...manifest.routes.flatMap(r => [r.html, r.md])]) {
    await cp('dist/' + file, host + '/' + file)
  }
  const install = bytes => JSON.parse(execFileSync('php', ['-r',
    'require "public/data/wpbl/pull.php"; echo json_encode(installRelease(stream_get_contents(STDIN), $argv[1]));', dir],
    { input: bytes, stdio: 'pipe' }))
  const first = await packRelease('dist')
  assert.equal(install(first).changed, true)
  assert.equal(install(first).changed, false)
  const link = dir + '/current-' + manifest.version
  const pointer = async () => JSON.parse(await readFile(link))
  const [initial, previous] = await pointer()
  assert.equal(previous, null)
  await writeFile(link, JSON.stringify(['../outside', null]))
  assert.throws(() => install(first))
  await writeFile(link, JSON.stringify([initial, null]))
  const corrected = JSON.parse(await readFile(dir + '/snapshot.json'))
  // A stolen-base correction does not affect any ranking or rate.
  const leader = corrected.periods.regular.leaders.batting[0]
  const before = leader.sb
  for (const data of [corrected, corrected.periods.regular]) {
    data.players.players.find(player => player.id === leader.id).batting.sb++
    const row = data.leaders.batting.find(player => player.id === leader.id)
    if (row) row.sb++
  }
  const temp = root + '/build'
  await mkdir(temp + '/dist/data/wpbl', { recursive: true })
  for (const item of ['node_modules', 'src', 'package-lock.json', 'index.html', 'vite.config.ts', 'tsconfig.json', 'package.json']) {
    await symlink(resolve(item), temp + '/' + item)
  }
  await cp('scripts', temp + '/scripts', { recursive: true })
  await cp('index.html', temp + '/dist/index.html')
  await writeFile(temp + '/correction.json', JSON.stringify(corrected))
  execFileSync(process.execPath, ['scripts/build-static-routes.mjs'], { cwd: temp,
    env: { ...process.env, WPBL_BUILD_SNAPSHOT: temp + '/correction.json' } })
  const update = await packRelease(temp + '/dist')
  const installed = install(update)
  assert.ok(installed.changed)
  assert.equal((await pointer())[1], initial)
  const active = (await pointer())[0]
  assert.notEqual(active, initial)
  const rootPath = dir + '/' + active
  const currentMap = await readFile(rootPath + '/sitemap.xml','utf8')
  const originalMap = await readFile(dir + '/' + initial + '/sitemap.xml','utf8')
  assert.equal(originalMap, await readFile('dist/sitemap.xml','utf8'))
  const dateOf = (xml, path) => xml.split('<loc>https://shesonfirst.com' + path + '</loc><lastmod>')[1].split('<')[0]
  assert.equal(dateOf(currentMap,'/schedule'),dateOf(originalMap,'/schedule'))
  assert.equal(dateOf(currentMap,'/leaders/2026/regular-season/batting'),corrected.manifest.fetchedAt.slice(0,10))
  const rollback = () => execFileSync('php', ['-r',
    'require "public/data/wpbl/release.php"; [$now,$old]=readPointer($argv[1]); switchRelease($argv[1],$old,$now);', link])
  rollback()
  assert.deepEqual(await pointer(),[initial,active])
  assert.equal((await verifyPages(dir + '/' + initial)).digest,sha(await readFile(dir + '/snapshot.json')))
  rollback()
  assert.deepEqual(await pointer(),[active,initial])
  const visible = JSON.parse(await readFile(rootPath + '/data/wpbl/snapshot.json'))
  assert.equal(visible.periods.regular.leaders.batting[0].sb, before + 1)
  assert.equal((await verifyPages(rootPath)).digest, installed.sha256)
  for (const mutate of [
    r => { delete r.pages['/schedule'] },
    r => { r.pages['/'].main = JSON.parse(gunzipSync(first)).pages['/'].main },
    r => { r.pages['/'].markdown = '' },
    r => { r.version = 'wrong-frontend' },
    r => { r.snapshot = '{}' },
    r => {
      const older = JSON.parse(r.snapshot)
      older.manifest.fetchedAt = '2026-01-01T00:00:00Z'
      r.snapshot = JSON.stringify(older)
      r.digest = sha(r.snapshot)
    },
  ]) {
    const broken = JSON.parse(gunzipSync(update))
    mutate(broken)
    assert.throws(() => install(gzipSync(JSON.stringify(broken))))
    assert.equal((await pointer())[0], active)
  }
  // The verifier must catch incorrect display values even with correct version markers.
  const file = rootPath + '/markdown/leaders/2026/regular-season/batting.md'
  const md = await readFile(file, 'utf8')
  await writeFile(file, md.replace(/^(\|\s*1\s*\|.*\|)\s*\d+\s*\|$/m, '$1 9999 |'))
  await assert.rejects(verifyPages(rootPath))
  assert.ok(install(update).changed)
  assert.equal((await verifyPages(dir + '/' + (await pointer())[0])).digest, installed.sha256)
})
