import { useContext } from 'react'
import { useParams } from 'react-router-dom'
import { getPlayer } from '../data/players'
import { SnapshotContext } from '../data/wpbl'
import Snapshot from './PlayerSeasonStats'

// A static reader cannot switch tabs. Print both periods without combining them.
export default function PlayerPeriods(props: Parameters<typeof Snapshot>[0]) {
  const snapshot = useContext(SnapshotContext)
  const { slug } = useParams()
  const postseason = snapshot?.periods?.postseason.players
  if (!postseason || !slug) return <Snapshot {...props} />
  const statsSlug = getPlayer(slug)?.statsSlug || slug
  return <>
    <Snapshot {...props} />
    <Snapshot {...props} period="postseason" throughDate={postseason.throughDate}
      sourceUrl={postseason.source.url} stats={postseason.players.find(record => record.slug === statsSlug)} />
  </>
}
