import { prepareSnapshot, templateVersion } from './wpbl-release.mjs'
import { loadRenderer, markdown } from './prerender.mjs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const siteDir = resolve(scriptDir, '..')
const distDir = resolve(siteDir, 'dist')
const routeDir = resolve(distDir, '_routes')
const siteUrl = 'https://shesonfirst.com'
const includePrivateReviews = process.env.INCLUDE_PRIVATE_REVIEWS === '1'

const escapeHtml = (value) => String(value)
  .replaceAll('&', '&amp;')
  .replaceAll('"', '&quot;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')

const escapeXml = (value) => escapeHtml(value).replaceAll("'", '&apos;')
const escapePattern = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function replaceMeta(html, attribute, key, content) {
  const pattern = new RegExp(`<meta\\s+${attribute}="${escapePattern(key)}"\\s+content="[^"]*"\\s*/?>`, 'i')
  const tag = `<meta ${attribute}="${key}" content="${escapeHtml(content)}" />`
  return pattern.test(html) ? html.replace(pattern, tag) : html.replace('</head>', `    ${tag}\n  </head>`)
}

function routeShell(baseHtml, route) {
  const url = `${siteUrl}${route.path === '/' ? '/' : route.path}`
  let html = baseHtml
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(route.title)}</title>`)
    .replace(/<link rel="canonical" href="[^"]*"\s*\/>/i, `<link rel="canonical" href="${escapeHtml(url)}" />`)

  html = replaceMeta(html, 'name', 'description', route.description)
  html = replaceMeta(html, 'name', 'robots', route.indexable === false ? 'noindex,nofollow' : 'index,follow')
  html = replaceMeta(html, 'property', 'og:type', route.type || 'website')
  html = replaceMeta(html, 'property', 'og:title', route.title)
  html = replaceMeta(html, 'property', 'og:description', route.description)
  html = replaceMeta(html, 'property', 'og:url', url)
  html = replaceMeta(html, 'name', 'twitter:title', route.title)
  html = replaceMeta(html, 'name', 'twitter:description', route.description)

  if (route.structuredData) {
    const json = JSON.stringify(route.structuredData).replaceAll('<', '\\u003c')
    html = html.replace('</head>', `    <script id="sof-structured-data" type="application/ld+json">${json}</script>\n  </head>`)
  }

  return html
}

const profiles = JSON.parse(await readFile(resolve(siteDir, 'src/data/editorialProfiles.json'), 'utf8'))
const playerRedirects = Object.keys(profiles).map(slug => ({ from: `/features/${slug}`, to: `/inaugural-60/${slug}` }))

const { render, allPlayers, articles } = await loadRenderer()
const publisher = JSON.parse(await readFile(resolve(siteDir, 'src/data/publisher.json'), 'utf8'))
const boards = JSON.parse(await readFile(resolve(siteDir, 'src/data/leaderboards.json'), 'utf8'))
const routes = [
  ...['/', '/inaugural-60', '/schedule', '/leaders', '/blog', '/about', '/contact', '/terms'].map(path => ({ path })),
  ...allPlayers.map(({ slug, team }) => ({
    path: '/inaugural-60/' + slug, team, lastmod: profiles[slug]?.updated,
  })),
  ...articles.map(({ slug, date }) => ({ path: '/blog/' + slug, lastmod: date })),
  ...boards.map(({ path }) => ({ path })),
  { path: '/analysis/wpbl-first-month', indexable: false },
]
if (allPlayers.length !== 60) throw Error('Incomplete player roster')

const baseHtml = await readFile(resolve(distDir, 'index.html'), 'utf8')
await mkdir(routeDir, { recursive: true })

if (!includePrivateReviews) {
  await rm(resolve(distDir, 'review'), { recursive: true, force: true })
}

const { snapshot, digest } = await prepareSnapshot(distDir)
const version = await templateVersion()
const serve = file => 'data/wpbl/serve.php?file=' + file
const statsRoutes = []
const aliases = []
const markdownRules = []
const routeRules = []
const resources = new Map()
await mkdir(resolve(distDir, 'markdown'), { recursive: true })
for (const [index, route] of routes.entries()) {
  const { markup: rendered, metadata } = render(route.path, snapshot)
  if (metadata.path !== route.path || metadata.noindex !== (route.indexable === false)) {
    throw Error('Incorrect metadata at ' + route.path)
  }
  let html = routeShell(baseHtml, { ...route, ...metadata })
  if (route.indexable !== false) {
    const usesStats = route.path === '/' || route.path === '/schedule' || route.path === '/leaders'
      || route.path.startsWith('/leaders/') || route.path.startsWith('/inaugural-60/')
    // A feed check alone never advances lastmod.
    if (usesStats) {
      const board = boards.find(b => b.path === route.path)
      const through = board ? snapshot.periods[board.period].leaders.throughDate : snapshot.manifest.throughDate
      route.lastmod = [route.lastmod, through].filter(Boolean).sort().pop()
    }
    const body = usesStats ? rendered.replace('<main id="main">', `<main id="main" data-snapshot="${digest}">`) : rendered
    const url = siteUrl + route.path
    const alternate = '/markdown/' + (route.path.slice(1) || 'index') + '.md'
    await mkdir(dirname(resolve(distDir, '.' + alternate)), { recursive: true })
    let text = markdown(body, url)
    if (usesStats) {
      const html = route.path === '/' ? 'index.html' : `_routes/${String(index).padStart(3, '0')}.html`
      statsRoutes.push({ path: route.path, html, md: alternate.slice(1) })
      text += `\n<!-- wpbl-snapshot: ${digest} -->\n`
    }
    await writeFile(resolve(distDir, '.' + alternate), text)
    html = html.replace('<div id="root"></div>', () => `<div id="root">${body}</div>`)
    const pattern = route.path === '/' ? '^$' : `^${escapePattern(route.path.slice(1))}/?$`
    markdownRules.push(`  RewriteCond %{HTTP_ACCEPT} "(^|,)[[:space:]]*text/markdown([[:space:]]*[,;]|$)" [NC]
  RewriteCond %{HTTP_ACCEPT} "!text/markdown[[:space:]]*;[[:space:]]*q=0([.]0*)?([[:space:]]*[,;]|$)" [NC]
  RewriteRule ${pattern} ${usesStats ? serve(alternate.slice(1)) : alternate.slice(1)} [L]`)
    const section = route.team || (usesStats && route.path !== '/' ? 'Schedule and leaderboards'
      : route.path.startsWith('/blog') ? 'Reporting, methodology and sources'
      : ['/', '/inaugural-60'].includes(route.path) ? 'Start here' : 'Publisher, corrections and reuse')
    if (!resources.has(section)) resources.set(section, [])
    resources.get(section).push(`- [${metadata.title.split(' | ')[0]}](${url}) ([Markdown](${siteUrl}${alternate}))`)
  }
  if (route.path === '/') {
    // Expose the publisher independently for readers that only inspect top-level types.
    const organization = JSON.stringify({ '@context': 'https://schema.org', ...publisher }).replaceAll('<', '\\u003c')
    html = html.replace('</head>', () => `<script type="application/ld+json" id="sof-publisher">${organization}</script>\n  </head>`)
    await writeFile(resolve(distDir, 'index.html'), html)
    continue
  }

  const filename = `${String(index).padStart(3, '0')}.html`
  await writeFile(resolve(routeDir, filename), html)
  if (route.indexable !== false) {
    aliases.push('  RewriteCond %{THE_REQUEST} "^[A-Z]+[[:space:]]+/_routes/" [NC]',
      '  RewriteRule ^_routes/' + escapePattern(filename) + '$ ' + route.path + ' [R=301,L,NE]',
      '  RewriteRule ^' + escapePattern(route.path.slice(1)) + '/+$ ' + route.path + ' [R=301,L,NE]')
  }
  routeRules.push(`  RewriteRule ^${escapePattern(route.path.slice(1))}/?$ _routes/${filename} [L]`)
}

await writeFile(resolve(distDir, 'llms.txt'), `# She's On First

> Independent women’s baseball coverage, including sourced stories and dated WPBL statistics. Some players have season data only. Check each page for reporting dates and sources.

Use the [WPBL snapshot](https://shesonfirst.com/data/wpbl/snapshot.json) for machine-readable data. Keep regular season and postseason separate. Cite the through-date for results. The last check time records a source check only.

${[...resources].map(([heading, links]) => '## ' + heading + '\n\n' + links.join('\n')).join('\n\n')}

Search indexing is welcome. AI training is not permitted. Contact baseball@shesonfirst.com for corrections or reuse requests.
`)

const notFoundHtml = routeShell(baseHtml, {
  path: '/404',
  title: "Page Not Found | She's On First",
  description: 'The requested page could not be found.',
  indexable: false,
})
await writeFile(resolve(distDir, '404.html'), notFoundHtml)

const sitemapRoutes = routes.filter((route) => route.indexable !== false)
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapRoutes.map((route) => `  <url><loc>${escapeXml(`${siteUrl}${route.path === '/' ? '/' : route.path}`)}</loc>${route.lastmod ? `<lastmod>${escapeXml(route.lastmod)}</lastmod>` : ''}</url>`).join('\n')}
</urlset>
`
await writeFile(resolve(distDir, 'sitemap.xml'), sitemap)

if (statsRoutes.length !== 67) throw Error('Incomplete stats route set')
await writeFile(resolve(distDir, 'data/wpbl/routes.json'), JSON.stringify({ version, routes: statsRoutes }, null, 2))

const htaccess = `# Generated by scripts/build-static-routes.mjs. Do not edit dist/.htaccess by hand.
Options -MultiViews
DirectoryIndex index.html
ErrorDocument 404 /404.html

<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteBase /
  RewriteCond %{HTTPS} off
  RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]
${playerRedirects.map(({from, to}) => `  RewriteRule ^${escapePattern(from.slice(1))}/?$ ${to} [R=301,L,NE]`).join('\n')}
  # Only redirect direct requests, never an internal route rewrite.
  RewriteCond %{THE_REQUEST} "^[A-Z]+[[:space:]]+/index[.]html" [NC]
  RewriteRule ^index[.]html$ / [R=301,L]
  RewriteRule ^analysis/wpbl-first-month/?$ - [R=404,L]
${aliases.join('\n')}
  RewriteCond %{THE_REQUEST} "^[A-Z]+[[:space:]]+/_routes/" [NC]
  RewriteRule ^_routes/ - [R=404,L]
${markdownRules.join('\n')}
  RewriteCond %{THE_REQUEST} "^[A-Z]+[[:space:]]+/data/wpbl/serve[.]php" [NC]
  RewriteRule ^data/wpbl/serve[.]php$ - [R=404,L]
  RewriteRule ^sitemap[.]xml$ ${serve('sitemap.xml')} [L]
  # Resolve stats URLs directly, including LiteSpeed single-pass rewrites.
  RewriteRule ^data/wpbl/(?:current-|wpbl-set-) - [F,L]
${statsRoutes.map(({path,html,md}) => {
    const pattern = path === '/' ? '^$' : '^' + escapePattern(path.slice(1)) + '/?$'
    return '  RewriteRule ' + pattern + ' ' + serve(html) + ' [L]\n' +
      '  RewriteRule ^(' + escapePattern(html) + '|' + escapePattern(md) + ')$ ' + serve('$1') + ' [L]'
  }).join('\n')}
  RewriteRule ^(data/wpbl/(?:snapshot|players|leaders|schedule|manifest)\\.json)$ ${serve('$1')} [L]
  RewriteCond %{REQUEST_FILENAME} -f [OR]
  RewriteCond %{REQUEST_FILENAME} -d
  RewriteRule ^ - [L]
${routeRules.join('\n')}
</IfModule>

<IfModule mod_deflate.c>
  AddOutputFilterByType DEFLATE text/html text/plain text/css application/javascript application/json image/svg+xml
</IfModule>
<IfModule mod_expires.c>
  ExpiresActive On
  ExpiresByType text/css "access plus 1 year"
  ExpiresByType application/javascript "access plus 1 year"
  ExpiresByType image/png "access plus 7 days"
  ExpiresByType image/svg+xml "access plus 7 days"
  ExpiresByType text/html "access plus 0 seconds"
</IfModule>
AddType text/markdown .md
AddCharset UTF-8 .md .txt
<IfModule mod_headers.c>
  <FilesMatch "[.]md$">
    Header set X-Robots-Tag "noindex, follow"
  </FilesMatch>
  <FilesMatch "\\.(html|md)$">
    Header merge Vary Accept
    Header set Cache-Control "no-cache"
  </FilesMatch>
  <Files "index.html">
    Header add Link "<https://shesonfirst.com/llms.txt>; rel=describedby"
  </Files>
  <FilesMatch "\\.(js|css)$">
    Header set Cache-Control "public, max-age=31536000, immutable"
  </FilesMatch>
  <FilesMatch "\\.(png|jpg|jpeg|svg|woff2?)$">
    Header set Cache-Control "public, max-age=604800"
  </FilesMatch>
</IfModule>
`
await writeFile(resolve(distDir, '.htaccess'), htaccess)
await writeFile(resolve(distDir, 'build-manifest.json'), `${JSON.stringify({
  generatedAt: new Date().toISOString(),
  routeShells: routes.length,
  sitemapUrls: sitemapRoutes.length,
  privateReviewsIncluded: includePrivateReviews,
  playerRedirects,
}, null, 2)}\n`)

console.log(`Generated ${routes.length} route shells, ${sitemapRoutes.length} sitemap URLs, and a true 404 fallback. Private reviews: ${includePrivateReviews ? 'included' : 'excluded'}.`)
