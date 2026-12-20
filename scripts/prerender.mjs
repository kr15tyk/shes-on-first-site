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
    return (await import(pathToFileURL(outDir + '/render.mjs'))).render
  } finally {
    await rm(outDir, { recursive: true, force: true })
  }
}

export function markdown(markup, url) {
  const main = new DOMParser().parseFromString(markup, 'text/html').querySelector('main')
  if (main.querySelectorAll('h1').length !== 1) throw Error('Expected one primary heading at ' + url)
  for (const link of main.querySelectorAll('a[href]')) {
    link.setAttribute('href', new URL(link.getAttribute('href'), url).href)
  }
  for (const el of main.querySelectorAll('span,b,strong,time,small,a,abbr')) {
    if (el.nextSibling && !/^[\s.,:;!?)]/.test(el.nextSibling.textContent)) el.after(' ')
  }
  const text = NodeHtmlMarkdown.translate(main.innerHTML, { ignore: ['img','svg','button','select','input','nav'] })
  return text.trim() + '\n\nSource: ' + url + '\n'
}
