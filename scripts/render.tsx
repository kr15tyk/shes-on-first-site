import { SeoCapture } from '../src/components/Seo'
export { allPlayers } from '../src/data/players'
export { articles } from '../src/data/articles'
import { renderToStaticMarkup } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom'
import App from '../src/App'
import { SnapshotContext } from '../src/data/wpbl'
import type { WpblData } from '../src/data/wpbl'

export function render(path: string, snapshot: WpblData) {
  const metadata: object[] = []
  const markup = renderToStaticMarkup(
    <SeoCapture.Provider value={props => metadata.push(props)}>
    <SnapshotContext.Provider value={snapshot}>
      <StaticRouter location={path}><App /></StaticRouter>
    </SnapshotContext.Provider>
    </SeoCapture.Provider>
  )
  if (metadata.length !== 1) throw Error('Expected one metadata block at ' + path)
  return { markup, metadata: metadata[0] }
}
