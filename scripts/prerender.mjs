import { build } from 'vite'
import { DOMParser } from 'linkedom'
import { NodeHtmlMarkdown } from 'node-html-markdown'
import { mkdtemp, rm } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

// Keep the server bundle and its data outside the deployable directory.
export async function loadRenderer() {
  const outDir = await mkdtemp('node_modules/.sof-render-')
  try {
    await build({ logLevel: 'error', build: {
      ssr: 'scripts/render.tsx', outDir, copyPublicDir: false,
      rollupOptions: { output: { entryFileNames: 'render.mjs' } },
    } })
    // Editorial profiles are HTML fragments. Provide the body a browser creates.
    globalThis.DOMParser = class extends DOMParser {
      parseFromString(html, type) {
        return super.parseFromString('<html><body>' + html + '</body></html>', type)
      }
    }
    return await import(pathToFileURL(outDir + '/render.mjs').href)
  } finally {
    await rm(outDir, { recursive: true, force: true })
  }
}

export function markdown(markup, url) {
  const main = new DOMParser().parseFromString(markup, 'text/html').querySelector('main')
  if (main.querySelectorAll('h1').length !== 1) throw Error('Expected one primary heading at ' + url)
  // Flattening an entire card into one Markdown link joins its labels and values.
  const doc = main.ownerDocument
  const create = (tag, value) => {
    const node = doc.createElement(tag)
    if (value) node.textContent = value
    return node
  }
  for (const el of main.querySelectorAll('nav,button,select,input,svg,.roster-discovery,.roster-results-row,.data-toolbar,.player-photo-note')) el.remove()
  for (const grid of main.querySelectorAll('.sixty-grid')) {
    const table = create('table')
    const heading = create('tr')
    for (const title of ['Player','Position','Team','Coverage']) heading.append(create('th', title))
    table.append(heading)
    for (const card of grid.querySelectorAll('a.ptile')) {
      const row = create('tr')
      const link = create('a', card.querySelector('h3').textContent)
      link.setAttribute('href', card.getAttribute('href'))
      const cell = create('td')
      cell.append(link)
      const [position, team] = card.querySelector('.meta').textContent.split(' · ')
      const coverage = card.querySelector('.pt-profile-link') ? 'Profile and stats' : 'Season data'
      row.append(cell, create('td', position), create('td', team), create('td', coverage))
      table.append(row)
    }
    grid.replaceWith(table)
  }
  for (const card of main.querySelectorAll('a.card')) {
    const link = create('a', card.querySelector('.card-title').textContent)
    link.setAttribute('href', card.getAttribute('href'))
    const heading = create('h3')
    heading.append(link)
    const byline = [...card.querySelectorAll('.card-meta span:not(.dot)')].map(el => el.textContent).join(' · ')
    card.replaceWith(heading, create('p', card.querySelector('.card-dek').textContent), create('p', byline))
  }
  for (const el of main.querySelectorAll('img')) el.remove()
  for (const link of main.querySelectorAll('a[href]')) {
    link.setAttribute('href', new URL(link.getAttribute('href'), url).href)
  }
  for (const el of main.querySelectorAll('span,b,strong,time,small,a,abbr')) {
    if (el.nextSibling && !/^[\s.,:;!?)]/.test(el.nextSibling.textContent)) el.after(' ')
  }
  const text = NodeHtmlMarkdown.translate(main.innerHTML, { ignore: ['img','svg','button','select','input','nav'] })
  return text.trim() + '\n\nSource: ' + url + '\n'
}
