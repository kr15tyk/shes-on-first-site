// Read-only check. Run against the local preview or explicitly select production.
import assert from 'node:assert/strict'
import { readFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { DOMParser } from 'linkedom'
import { parts, sha } from './wpbl-release.mjs'
import { verifyPages } from './verify-wpbl-pages.mjs'

const origin = process.argv[2] || 'http://127.0.0.1:4188'
assert.ok(/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) || /^https:\/\/shesonfirst\.com(?:\/r1-stage-[a-f0-9]{16})?$/.test(origin))
const tmp = await mkdtemp(join(tmpdir(), 'verify-wpbl-'))
const base = 'https://shesonfirst.com'
let requests = 0
const discovery = process.argv.includes('--discovery')
let generation
const tracked = new Set(['snapshot', ...parts].map(key => '/data/wpbl/' + key + '.json'))
async function get(path, accept) {
  const r = await fetch(origin + path, { headers: { accept }, redirect: 'manual', signal: AbortSignal.timeout(15000) })
  assert.equal(r.status, 200, path + ' ' + accept)
  assert.ok(r.headers.get('content-type')?.startsWith(accept), path + ' ' + accept)
  if ((discovery || origin.startsWith(base)) && tracked.has(path)) {
    const current = r.headers.get('x-wpbl-release')
    assert.match(current || '', /^wpbl-set-[a-f0-9]{24}$/, path)
    generation ??= current
    assert.equal(current, generation, path)
  }
  requests++
  return r.text()
}
async function save(file, content) {
  const path = join(tmp, file)
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, content)
}

try {
  const dir = 'data/wpbl/'
  const routes = await readFile('dist/' + dir + 'routes.json', 'utf8')
  await save(dir + 'routes.json', routes)
  const { routes: stats } = JSON.parse(routes)
  for (const route of stats) {
    tracked.add(route.path)
    tracked.add('/' + route.md)
  }
  const xml = await readFile('dist/sitemap.xml', 'utf8')
  const paths = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => new URL(m[1]).pathname)
  assert.equal(new Set(paths).size, 75)
  for (const key of ['snapshot', ...parts]) await save(dir + key + '.json', await get('/' + dir + key + '.json', 'application/json'))
  const llms = await get('/llms.txt', 'text/plain')
  const sitemap = await fetch(origin + '/sitemap.xml', { redirect: 'error', signal: AbortSignal.timeout(15000) })
  assert.equal(sitemap.status, 200)
  const actual = await sitemap.text()
  if (discovery) {
    assert.equal(sitemap.headers.get('x-wpbl-release'), generation)
    const check = async (path, target) => {
      const response = await fetch(origin + path, { redirect: 'manual', signal: AbortSignal.timeout(15000) })
      await response.body?.cancel()
      requests++
      assert.equal(response.status, target ? 301 : 404, path)
      if (target) assert.equal(new URL(response.headers.get('location'), origin).pathname, target, path)
    }
    await check('/index.html','/')
    for (const path of paths.slice(1)) await check(path + '/', path)
    for (const [i, path] of paths.entries()) {
      if (!i) continue
      const prefix = '/_routes/' + String(i).padStart(3,'0') + '.html'
      await check(prefix, path)
    }
    for (const rule of JSON.parse(await readFile('dist/build-manifest.json')).playerRedirects) {
      await check(rule.from, rule.to)
    }
    for (const path of ['/analysis/wpbl-first-month','/_routes/075.html','/missing-public-route','/data/wpbl/serve.php?file=index.html']) await check(path)
  }
  async function worker() {
    while (paths.length) {
      const path = paths.shift()
      const route = stats.find(r => r.path === path)
      const md = 'markdown/' + (path.slice(1) || 'index') + '.md'
      assert.ok(actual.includes('<loc>' + base + path + '</loc>') && llms.includes(base + '/' + md), path)
      const html = await get(path, 'text/html')
      const doc = new DOMParser().parseFromString(html, 'text/html')
      assert.equal(doc.querySelectorAll('h1').length, 1, path)
      assert.equal(doc.querySelector('link[rel=canonical]').getAttribute('href'), base + path)
      const text = await get(path, 'text/markdown')
      assert.equal(text, await get('/' + md, 'text/markdown'), md)
      assert.ok(text.includes('Source: ' + base + path + '\n'))
      if (route) {
        await save(route.html, html)
        await save(route.md, text)
      }
    }
  }
  await Promise.all([worker(), worker(), worker()])
  const result = await verifyPages(tmp)
  assert.equal(sha(await get('/data/wpbl/snapshot.json', 'application/json')), result.digest, 'Snapshot changed during audit; run again')
  if (origin === base) {
    const status = JSON.parse(await get('/data/wpbl/pull-status.json', 'application/json'))
    assert.ok(status.ok && status.sha256 === result.digest && status.pages === result.pages && status.template === JSON.parse(routes).version)
  }
  console.log({ origin, generation, requests: requests + 1, publicPages: 75, ...result })
} finally {
  await rm(tmp, { recursive: true, force: true })
}
