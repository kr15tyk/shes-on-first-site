import { renderToStaticMarkup } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom'
import App from '../src/App'
import { SnapshotContext } from '../src/data/wpbl'
import snapshot from '../public/data/wpbl/snapshot.json'

export function render(path: string) {
  return renderToStaticMarkup(
    <SnapshotContext.Provider value={snapshot}>
      <StaticRouter location={path}><App /></StaticRouter>
    </SnapshotContext.Provider>
  )
}
