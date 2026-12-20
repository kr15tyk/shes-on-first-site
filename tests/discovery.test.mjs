import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir, stat } from 'node:fs/promises'
import { DOMParser } from 'linkedom'

const read = file => readFile('dist/' + file, 'utf8')
const origin = 'https://shesonfirst.com'

test('75 canonical pages have unique search metadata, local links, images and parseable structured data', async () => {
  const sitemap = await read('sitemap.xml')
  const paths = new Set([...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]))
  assert.equal(paths.size, 75)
  const titles = new Set(), descriptions = new Set()
  const index = await read('llms.txt')
  const games = JSON.parse(await read('data/wpbl/snapshot.json')).schedule.games
  const pages = new Map()
  for (const file of ['index.html', ...(await readdir('dist/_routes')).map(f => '_routes/' + f)]) {
    const doc = new DOMParser().parseFromString((await read(file)).replace(/ item(Type|Prop|ID)=/g, attr => attr.toLowerCase()), 'text/html')
    const url = doc.querySelector('link[rel=canonical]').href
    if (!paths.has(url)) {
      assert.equal(url, origin + '/analysis/wpbl-first-month')
      assert.match(doc.querySelector('meta[name=robots]').content, /noindex/)
      continue
    }
    assert.ok(!pages.has(url), url)
    pages.set(url, doc)
    const path = new URL(url).pathname
    const description = doc.querySelector('meta[name=description]').content
    const title = doc.querySelector('title').textContent
    assert.ok(title && description, url)
    titles.add(title)
    descriptions.add(description)
    assert.equal(doc.querySelector('meta[name=robots]').content,'index,follow')
    assert.equal(doc.querySelector('meta[property="og:url"]').content, url)
    for (const [kind, attr] of [['og','property'],['twitter','name']]) {
      for (const [name, text] of [['title', title], ['description',description]]) {
        assert.equal(doc.querySelector('meta[' + attr + '="' + kind + ':' + name + '"]').content, text, path)
      }
      const image = doc.querySelector('meta[' + attr + '="' + kind + ':image"]').content
      assert.ok((await stat('dist' + new URL(image).pathname)).size)
    }
    for (const image of doc.querySelectorAll('img[src]')) {
      const target = new URL(image.getAttribute('src'), url)
      if (target.origin === origin) assert.ok((await stat('dist' + target.pathname)).size)
    }
    const md = await read('markdown/' + (path.slice(1) || 'index') + '.md')
    assert.doesNotMatch(md, /SeasonTeam|Season data[A-Z]|FeaturesBuilding|undefined|\[object Object\]/)
    assert.ok(index.includes('](' + url + ')'))
    const schema = JSON.parse(doc.querySelector('#sof-structured-data').textContent)
    assert.equal(schema['@context'],'https://schema.org')
    assert.ok(schema['@type'])
    if (path.startsWith('/inaugural-60/')) {
      assert.equal(schema['@type'],'ProfilePage')
      assert.equal(schema.mainEntity['@type'],'Person')
      assert.equal(schema.mainEntity.url, url)
      assert.equal(schema.mainEntity.name, doc.querySelector('h1').textContent)
      assert.equal(schema.mainEntity.memberOf['@type'],'SportsTeam')
      assert.ok(title.includes(schema.mainEntity.memberOf.name))
      assert.equal(schema.breadcrumb.itemListElement.at(-1).item, url)
      assert.equal(doc.querySelectorAll('.player-related a').length,7)
      assert.equal(title.includes('& Profile'), !!doc.querySelector('#player-story'))
    }
    if (path === '/inaugural-60') {
      assert.equal(new Set(schema.mainEntity.itemListElement.map(p => p.url)).size,60)
      assert.equal(md.match(/^\| \[/gm)?.length,60)
    }
    if (path.startsWith('/blog/')) {
      assert.equal(schema['@type'],'Article')
      assert.ok(schema.author.name && schema.publisher['@id'] && schema.datePublished)
    }
    if (path.startsWith('/leaders/')) {
      assert.equal(schema['@type'],'Dataset')
      assert.equal(doc.querySelectorAll('[itemtype="https://schema.org/ItemList"]').length,1)
      assert.equal(doc.querySelectorAll('[itemprop=position]').length, doc.querySelectorAll('tbody tr').length)
    }
    if (path === '/schedule') {
      const events = [...doc.querySelectorAll('[itemtype="https://schema.org/SportsEvent"]')]
      assert.deepEqual(events.map(e => e.querySelector('[itemprop=startDate]').content),games.map(g => g.start))
    }
  }
  assert.deepEqual([pages.size,titles.size,descriptions.size],[75,75,75])
  for (const [url,doc] of pages) {
    for (const a of doc.querySelectorAll('a[href]')) {
      const link = new URL(a.getAttribute('href'),url)
      if (link.origin !== origin) continue
      assert.ok(pages.has(origin + link.pathname), url + ' -> ' + link.href)
      if (link.hash) assert.ok(pages.get(origin + link.pathname).getElementById(link.hash.slice(1)), link.href)
    }
  }
})
