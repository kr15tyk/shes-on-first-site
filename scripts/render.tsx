import { renderToStaticMarkup } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom'
import App from '../src/App'
import { SnapshotContext } from '../src/data/wpbl'
import type { WpblData } from '../src/data/wpbl'

export function render(path: string, snapshot: WpblData) {
  return renderToStaticMarkup(
    <SnapshotContext.Provider value={snapshot}>
      <StaticRouter location={path}><App /></StaticRouter>
    </SnapshotContext.Provider>
  )
}
