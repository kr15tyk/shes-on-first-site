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

const nameCorrections = JSON.parse(await readFile(resolve(siteDir, 'src/data/playerNameCorrections.json'), 'utf8'))
const playerSource = await readFile(resolve(siteDir, 'src/data/players.ts'), 'utf8')
const playerLinePattern = /^\s+\[(['"])(.*?)\1,\s*(['"])(.*?)\3\],$/gm
const players = [...playerSource.matchAll(playerLinePattern)].map((match) => ({
  name: nameCorrections[match[2]]?.name || match[2],
  position: match[4],
  slug: match[2]
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, ''),
}))

if (players.length !== 60) throw new Error(`Expected 60 roster players, found ${players.length}`)

const articleSource = await readFile(resolve(siteDir, 'src/data/articles.ts'), 'utf8')
const articlePattern = /\{\s+slug: '([^']+)',\s+title: '([^']+)',\s+dek: '([^']+)',[\s\S]*?\s+date: '([^']+)'/g
const articles = [...articleSource.matchAll(articlePattern)].map((match) => ({
  slug: match[1],
  title: match[2],
  description: match[3],
  date: match[4],
}))

const publisher = JSON.parse(await readFile(resolve(siteDir, 'src/data/publisher.json'), 'utf8'))
const boards = JSON.parse(await readFile(resolve(siteDir, 'src/data/leaderboards.json'), 'utf8'))
const routes = [
  {
    path: '/',
    title: "She's On First — Women's Baseball Profiles, Data & Stories",
    description: 'Independent women’s baseball coverage built around sourced player profiles, transparent WPBL data, and original stories.',
    structuredData: {
      '@context': 'https://schema.org',
      '@type': 'WebSite', publisher: { '@id': publisher['@id'] },
      name: "She's On First",
      url: `${siteUrl}/`,
    },
  },
  {
    path: '/inaugural-60',
    title: "The Inaugural 60 | She's On First",
    description: 'Search the working roster of 60 players across the four inaugural WPBL teams and open each player’s player page with her profile and season statistics.',
    structuredData: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'The Inaugural 60', numberOfItems: 60, url: `${siteUrl}/inaugural-60` },
  },
  { path: '/schedule', title: "2026 WPBL Schedule & Results | She's On First", description: 'Browse the inaugural WPBL schedule and completed results by date, status, and team.' },
  {
    path: '/leaders',
    title: "2026 WPBL Leaders | She's On First",
    description: 'Compare 2026 WPBL batting and pitching leaders across the regular season and postseason.',
    structuredData: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: '2026 WPBL Leaders', url: `${siteUrl}/leaders` },
  },
  { path: '/blog', title: "Project Notes | She's On First", description: "Reporting, methodology, sourcing notes, and collaboration information from She's On First." },
  {
    path: '/about',
    title: "Our Mission | She's On First",
    description: "Why She's On First is building a sourced, independent record of women’s baseball and the WPBL’s Inaugural 60.",
    structuredData: { '@context': 'https://schema.org', '@type': 'AboutPage', name: "Our Mission — She's On First", url: `${siteUrl}/about` },
  },
  { path: '/contact', title: "Contact She's On First", description: 'Send corrections, sources and story ideas to the editors.',
    structuredData: { '@context': 'https://schema.org', '@type': 'ContactPage', name: "Contact She's On First", url: siteUrl + '/contact' } },
  { path: '/terms', title: "Terms of Use | She's On First", description: 'How to cite our reporting and use materials on this site.' },
  ...players.map(({ slug, name, position }) => ({ slug, name: profiles[slug]?.name || name, position })).map((player) => ({
    path: `/inaugural-60/${player.slug}`,
    title: `${player.name} — WPBL Player | She's On First`,
    description: `${player.name} is part of the WPBL’s Inaugural 60. View her player profile and separate regular-season and postseason statistics.`,
    type: 'profile',
    indexable: profiles[player.slug]?.published !== false,
    lastmod: profiles[player.slug]?.updated,
    structuredData: { '@context': 'https://schema.org', '@type': 'Person', name: player.name, jobTitle: `Professional baseball ${player.position}`, url: `${siteUrl}/inaugural-60/${player.slug}` },
  })),
  ...articles.map((article) => ({
    path: `/blog/${article.slug}`,
    title: `${article.title} | She's On First`,
    description: article.description,
    type: 'article',
    lastmod: article.date,
    structuredData: { '@context': 'https://schema.org', '@type': 'Article', headline: article.title, description: article.description, datePublished: article.date, mainEntityOfPage: `${siteUrl}/blog/${article.slug}` },
  })),
  ...boards.map(({ path, category, label }) => {
    const name = `2026 WPBL ${label} Leaders`
    const description = `2026 WPBL ${label.toLowerCase()} leaders ranked by ${category === 'Batting' ? 'OPS' : 'ERA'}, with qualification rules and official box score sources.`
    return { path, title: `${name} | She's On First`, description,
      structuredData: { '@context': 'https://schema.org', '@type': 'Dataset', name, description, url: siteUrl + path } }
  }),
  {
    path: '/analysis/wpbl-first-month',
    title: "What the WPBL’s First Month Can Tell Us | She's On First",
    description: 'An unpublished analysis draft examining the sample sizes behind the early WPBL leaderboards.',
    type: 'article',
    indexable: false,
  },
]

const baseHtml = await readFile(resolve(distDir, 'index.html'), 'utf8')
await mkdir(routeDir, { recursive: true })

if (!includePrivateReviews) {
  await rm(resolve(distDir, 'review'), { recursive: true, force: true })
}

const { snapshot, digest } = await prepareSnapshot(distDir)
const version = await templateVersion()
const serve = file => 'data/wpbl/serve.php?file=' + file
const statsRoutes = []
const render = await loadRenderer()
const markdownRules = []
const routeRules = []
const resources = []
await mkdir(resolve(distDir, 'markdown'), { recursive: true })
for (const [index, route] of routes.entries()) {
  let html = routeShell(baseHtml, route)
  if (route.indexable !== false) {
    const rendered = render(route.path, snapshot)
    const usesStats = route.path === '/' || route.path === '/schedule' || route.path === '/leaders'
      || route.path.startsWith('/leaders/') || route.path.startsWith('/inaugural-60/')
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
    resources.push(`- [${route.title.split(' | ')[0]}](${url}) ([Markdown](${siteUrl}${alternate}))`)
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
  routeRules.push(`  RewriteRule ^${escapePattern(route.path.slice(1))}/?$ _routes/${filename} [L]`)
}

await writeFile(resolve(distDir, 'llms.txt'), `# She's On First

> Independent women’s baseball coverage, including sourced stories and dated WPBL statistics. Some players have season data only. Check each page for reporting dates and sources.

## Public pages

${resources.join('\n')}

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
${markdownRules.join('\n')}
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
