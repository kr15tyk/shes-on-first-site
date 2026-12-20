import boards from '../data/leaderboards.json'
import DataFreshness from '../components/DataFreshness'
import { Link } from 'react-router-dom'
import { allPlayers } from '../data/players'
import { formatRate, formatThroughDate, usePeriodData, SeasonPeriod, periodLabels } from '../data/wpbl'
import Seo from '../components/Seo'

const profileSlugs = new Map(allPlayers.map(p => [p.statsSlug || p.slug, p.slug]))

function PlayerName({ slug, name }: { slug: string; name: string }) {
  return profileSlugs.has(slug) ? (
    <Link itemProp="url" className="leader-player-link" to={`/inaugural-60/${profileSlugs.get(slug)}`}>{name}</Link>
  ) : <>{name}</>
}

type Board = typeof boards[number]

export default function Leaders({ board }: { board?: Board }) {
  const title = board ? `2026 WPBL ${board.label} Leaders` : '2026 WPBL Leaders'
  const path = board?.path ?? '/leaders'
  const description = board
    ? `2026 WPBL ${board.label.toLowerCase()} leaders ranked by ${board.category === 'Batting' ? 'OPS' : 'ERA'}, with qualification rules and official box score sources.`
    : 'Compare 2026 WPBL batting and pitching leaders across the regular season and postseason.'
  return <>
    <Seo title={`${title} | She's On First`} description={description} path={path}
      structuredData={{ '@context': 'https://schema.org', '@type': board ? 'Dataset' : 'CollectionPage',
        name: title, description, url: 'https://shesonfirst.com' + path }} />
    <header className="page-head">
      <div className="container">
        {board ? <Link className="back-link" to="/leaders">← All leaderboards</Link> : <span className="eyebrow">Inaugural Season</span>}
        <h1>{title}</h1>
        <p className="page-lede muted">{board
          ? board.category === 'Batting' ? 'Ranked by on-base plus slugging (OPS), highest first.' : 'Ranked by earned run average (ERA), lowest first.'
          : 'Compare qualified hitters and pitchers in the regular season and postseason.'}</p>
      </div>
    </header>
    <section className="section pt-0">
      <div className="container">
        <div className="filters leader-tabs" role="navigation" aria-label="2026 leaderboards">
          {boards.map(option => <Link key={option.path} to={option.path}
            aria-current={option.path === path ? 'page' : undefined}
            className={`chip ${option.path === path ? 'chip-on' : ''}`}>{option.label}</Link>)}
        </div>
        {board ? <BoardTable board={board} /> : boards.map(option =>
          <section className="board-section" key={option.path}>
            <h2><Link to={option.path}>{option.label} →</Link></h2>
            <BoardTable board={option} />
          </section>)}
      </div>
    </section>
  </>
}

function BoardTable({ board }: { board: Board }) {
  const period = board.period as SeasonPeriod
  const category = board.category
  const { data, error, loading } = usePeriodData(period)
  return <div data-board={board.path}>
    <DataFreshness period={period} />
    {loading && <div className="data-state panel">Calculating the inaugural-season leaders…</div>}
    {error && <div className="data-state panel">{error}</div>}

    {data && !data.leaders[category === 'Batting' ? 'batting' : 'pitching'].length &&
      <p>No players have qualified for this leaderboard yet.</p>}
    {data && category === 'Batting' && (
      <div className="leaderboard-panel panel table-wrap" tabIndex={0}>
        <table itemScope itemType="https://schema.org/ItemList" aria-label={board.label} className="table leaders-table">
          <thead><tr><th>#</th><th className="ta-left">Player</th><th>Team</th><th>G</th><th>PA</th><th>AVG</th><th>OPS</th><th>HR</th><th>RBI</th><th>SB</th></tr></thead>
          <tbody>
            {data.leaders.batting.map((player) => (
              <tr key={player.id} itemProp="itemListElement" itemScope itemType="https://schema.org/ListItem">
                <td itemProp="position" className="rank">{player.rank}</td>
                <td className="ta-left strong"><span itemProp="name"><PlayerName slug={player.slug} name={player.name} /></span><span className="leader-position">{player.position}</span></td>
                <td><span className="team-code compact">{player.teamAbbr}</span></td>
                <td>{player.g}</td><td>{player.pa}</td><td>{formatRate(player.avg)}</td><td className="leader-highlight">{formatRate(player.ops)}</td><td>{player.hr}</td><td>{player.rbi}</td><td>{player.sb}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}

    {data && category === 'Pitching' && (
      <div className="leaderboard-panel panel table-wrap" tabIndex={0}>
        <table itemScope itemType="https://schema.org/ItemList" aria-label={board.label} className="table leaders-table">
          <thead><tr><th>#</th><th className="ta-left">Player</th><th>Team</th><th>G</th><th>IP</th><th>ERA</th><th>WHIP</th><th>SO</th></tr></thead>
          <tbody>
            {data.leaders.pitching.map((player) => (
              <tr key={player.id} itemProp="itemListElement" itemScope itemType="https://schema.org/ListItem">
                <td itemProp="position" className="rank">{player.rank}</td>
                <td className="ta-left strong"><span itemProp="name"><PlayerName slug={player.slug} name={player.name} /></span><span className="leader-position">{player.position}</span></td>
                <td><span className="team-code compact">{player.teamAbbr}</span></td>
                <td>{player.g}</td><td>{player.ip}</td><td className="leader-highlight">{player.era.toFixed(2)}</td><td>{player.whip.toFixed(2)}</td><td>{player.so}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}

    {data && (
      <div className="data-source">
        <strong>{periodLabels[period]}{data.leaders.throughDate ? ` through ${formatThroughDate(data.leaders.throughDate)}` : ': no completed games yet'}.</strong>{' '}
        {category === 'Batting' ? data.leaders.qualifications.batting : data.leaders.qualifications.pitching}.{' '}
        <a href={data.leaders.source.url} target="_blank" rel="noopener noreferrer">Official WPBL statistics feed</a>.
      </div>
    )}
  </div>
}
