import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { DOMParser } from 'linkedom'
import { parts, sha } from './wpbl-release.mjs'
import { validateSnapshot } from './wpbl-validation.mjs'

const json = async file => JSON.parse(await readFile(file))
const slugify = name => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
const metrics = {
  batting: ['g', 'pa', 'avg', 'obp', 'slg', 'ops', 'hr', 'rbi', 'sb'],
  pitching: ['g', 'ip', 'era', 'whip', 'so'],
}
function display(key, n) {
  if (['avg', 'obp', 'slg', 'ops'].includes(key)) return n.toFixed(3).replace(/^0/, '')
  if (['era', 'whip'].includes(key)) return n == null ? '—' : n.toFixed(2)
  return String(n)
}

export async function verifyPages(dir = 'dist') {
  const prefix = dir + '/data/wpbl/'
  const bytes = await readFile(prefix + 'snapshot.json')
  const snapshot = JSON.parse(bytes)
  validateSnapshot(snapshot)
  const digest = sha(bytes)
  const checked = new Date(snapshot.manifest.fetchedAt).toLocaleString('en-US', {
    timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  })
  for (const part of parts) assert.deepEqual(await json(prefix + part + '.json'), snapshot[part])
  const boards = await json('src/data/leaderboards.json')
  const aliases = new Map(Object.entries(await json('src/data/playerNameCorrections.json'))
    .map(([name, record]) => [slugify(name), record.statsSlug]))
  const { routes } = await json(prefix + 'routes.json')
  const paths = new Set(routes.map(r => r.path))
  assert.equal(paths.size, 67)
  for (const path of ['/', '/schedule', '/leaders', ...boards.map(b => b.path)]) assert.ok(paths.has(path), path)
  let profiles = 0, values = 0, rows = 0
  for (const { path, html, md } of routes) {
    const doc = new DOMParser().parseFromString(await readFile(dir + '/' + html, 'utf8'), 'text/html')
    const text = await readFile(dir + '/' + md, 'utf8')
    assert.equal(doc.querySelector('main')?.getAttribute('data-snapshot'), digest, path)
    assert.equal(doc.querySelector('link[rel="canonical"]').getAttribute('href'), 'https://shesonfirst.com' + path)
    assert.ok(text.includes('wpbl-snapshot: ' + digest) && text.includes('Source: https://shesonfirst.com' + path + '\n'), path)
    const notices = [...doc.querySelectorAll('main .data-source[role="status"]')]
    const expectedNotices = path === '/leaders' ? 4 : path.startsWith('/inaugural-60/') ? 2 : 1
    assert.equal(notices.length, expectedNotices, path)
    assert.ok(notices.every(n => n.textContent.includes(checked)), path + ' HTML check time')
    assert.equal(text.split('Last checked ' + checked).length - 1, expectedNotices, path + ' Markdown check time')
    if (path.startsWith('/inaugural-60/')) {
      profiles++
      const slug = path.split('/').pop()
      const sections = doc.querySelectorAll('.player-stats-section')
      assert.equal(sections.length, 2, path)
      for (const [i, period] of ['regular','postseason'].entries()) {
        const player = snapshot.periods[period].players.players.find(p => p.slug === (aliases.get(slug) || slug))
        const label = i ? 'Postseason' : 'Regular season'
        const segment = text.split('## ' + label + ' Snapshot')[1]?.split('\n## ')[0]
        assert.ok(segment && sections[i].querySelector('h2').textContent.includes(label), path + period)
        const expected = Object.entries(metrics).flatMap(([kind, keys]) =>
          player?.[kind] ? keys.map(key => [display(key, player[kind][key]), key.toUpperCase()]) : [])
        const actual = [...sections[i].querySelectorAll('.player-stat')].map(el =>
          [el.querySelector('b').textContent, el.querySelector('span').textContent])
        assert.deepEqual(actual, expected, path + period)
        const mdValues = [...segment.matchAll(/^\*\*([^*]+)\*\* (G|PA|AVG|OBP|SLG|OPS|HR|RBI|SB|IP|ERA|WHIP|SO)\s*$/gm)].map(m => m.slice(1))
        assert.deepEqual(mdValues, expected, path + period + ' markdown')
        if (!player) assert.ok(segment.includes('No completed-game'), path)
        values += expected.length
      }
    }
    if (path === '/schedule') {
      const cards = doc.querySelectorAll('.schedule-card')
      assert.equal(cards.length, snapshot.schedule.games.length)
      const scores = snapshot.schedule.games.filter(g => g.status === 'Final').flatMap(g => [g.awayScore, g.homeScore].map(String))
      assert.deepEqual([...doc.querySelectorAll('.schedule-card')].filter(c => c.querySelector('.game-status').textContent === 'Final')
        .flatMap(c => [...c.querySelectorAll('strong')].map(el => el.textContent)), scores)
      assert.deepEqual([...text.matchAll(/\*\*(\d+)\*\*/g)].map(m => m[1]), scores)
    }
    if (path === '/') {
      const ops = snapshot.leaders.batting.slice(0,3).map(p => display('ops', p.ops))
      assert.deepEqual([...doc.querySelectorAll('.season-leader b')].map(el => el.textContent), ops)
      for (const value of ops) assert.ok(text.includes(value))
    }
    if (path.startsWith('/leaders')) {
      const expected = boards.filter(b => path === '/leaders' || b.path === path)
      assert.equal(doc.querySelectorAll('[data-board]').length, expected.length)
      const mdRows = text.split('\n').filter(line => /^\|\s*\d+\s*\|/.test(line))
      for (const board of expected) {
        const kind = board.category.toLowerCase()
        const leaders = snapshot.periods[board.period].leaders
        const tr = doc.querySelectorAll(`[data-board="${board.path}"] tbody tr`)
        assert.equal(tr.length, leaders[kind].length)
        assert.ok(text.includes(leaders.qualifications[kind]))
        const keys = kind === 'batting' ? ['g','pa','avg','ops','hr','rbi','sb'] : metrics.pitching
        for (const [i, p] of leaders[kind].entries()) {
          const fields = [String(p.rank), p.teamAbbr, ...keys.map(k => display(k, p[k]))]
          const cells = [...tr[i].querySelectorAll('td')].map(c => c.textContent.trim())
          assert.ok(cells.splice(1,1)[0].startsWith(p.name))
          assert.deepEqual(cells, fields)
          const mdCells = mdRows.shift().split('|').slice(1,-1).map(c => c.trim())
          assert.ok(mdCells.splice(1,1)[0].includes(p.name), p.name)
          assert.deepEqual(mdCells, fields)
          if (path !== '/leaders') rows++
        }
      }
      assert.equal(mdRows.length, 0)
    }
  }
  assert.equal(profiles, 60)
  return { profiles, values, rows, pages: paths.size, digest }
}
