import { teamId } from '../components/PlayerDiscovery'
import DataFreshness from '../components/DataFreshness'
import { useMemo, useState } from 'react'
import { formatGameDate, formatGameTime, Game, SeasonPeriod, periodLabels, useWpblData } from '../data/wpbl'
import Seo from '../components/Seo'

const teamNames = ['Boston Hunters', 'Los Angeles Queens', 'New York Heights', 'San Francisco Firebells']

function GameCard({ game }: { game: Game }) {
  const final = game.status === 'Final'

  return (
    <article className="schedule-card panel" itemScope itemType="https://schema.org/SportsEvent"
      itemID={'https://shesonfirst.com/schedule#game-' + game.id}>
      <meta itemProp="name" content={game.awayTeam.name + ' at ' + game.homeTeam.name} />
      <meta itemProp="startDate" content={game.start} />
      <meta itemProp="sport" content="Baseball" />
      <div className="schedule-card-top">
        <span className={`game-status game-status-${game.status.toLowerCase()}`}>{game.status}</span>
        <span className="meta">{final ? 'Completed' : formatGameTime(game.start)}</span>
      </div>
      <div className="schedule-matchup">
        <div className="schedule-team-row" itemProp="awayTeam" itemScope
          itemType="https://schema.org/SportsTeam" itemID={teamId(game.awayTeam.name)}>
          <span className="team-code">{game.awayTeam.abbr}</span>
          <span itemProp="name">{game.awayTeam.name}</span>
          <strong>{final || game.status === 'Live' ? game.awayScore : '—'}</strong>
        </div>
        <div className="schedule-team-row" itemProp="homeTeam" itemScope
          itemType="https://schema.org/SportsTeam" itemID={teamId(game.homeTeam.name)}>
          <span className="team-code">{game.homeTeam.abbr}</span>
          <span itemProp="name">{game.homeTeam.name}</span>
          <strong>{final || game.status === 'Live' ? game.homeScore : '—'}</strong>
        </div>
      </div>
      <p className="meta">{game.period ? periodLabels[game.period] : 'Season type unavailable'}</p>
      {game.venue && <p className="meta schedule-venue">{game.venue}</p>}
    </article>
  )
}
export default function Schedule() {
  const { data, error, loading } = useWpblData()
  const [period, setPeriod] = useState('all')
  const [status, setStatus] = useState('All')
  const [team, setTeam] = useState('All teams')

  const grouped = useMemo(() => {
    const games = (data?.schedule.games || []).filter((game) => {
      const statusMatch = status === 'All' || game.status === status
      const teamMatch = team === 'All teams' || game.homeTeam.name === team || game.awayTeam.name === team
      return statusMatch && teamMatch && (period === 'all' || game.period === period)
    })

    return games.reduce<Record<string, Game[]>>((groups, game) => {
      const key = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(game.start))
      groups[key] = [...(groups[key] || []), game]
      return groups
    }, {})
  }, [data, status, team, period])

  return (
    <>
      <Seo
        title="2026 WPBL Schedule & Results | She's On First"
        description="Browse the inaugural WPBL schedule and completed results by date, status, and team."
        path="/schedule"
      />
      <header className="page-head">
        <div className="container">
          <span className="eyebrow">Inaugural Season</span>
          <h1>2026 WPBL Schedule</h1>
          <p className="page-lede muted">A clean, independent view of the league schedule and completed results.</p>
        </div>
      </header>

      <section className="section pt-0">
        <div className="container">
          <div className="data-toolbar panel" aria-label="Schedule filters">
            <div className="filters schedule-filters">
              {['All', 'Upcoming', 'Final'].map((option) => (
                <button
                  key={option}
                  type="button"
                  className={`chip ${status === option ? 'chip-on' : ''}`}
                  onClick={() => setStatus(option)}
                >
                  {option}
                </button>
              ))}
            </div>
            <label className="team-filter"><span>Season</span><select value={period} onChange={event => setPeriod(event.target.value)}>
              <option value="all">All games</option><option value="regular">Regular season</option><option value="postseason">Postseason</option>
            </select></label>
            <label className="team-filter">
              <span>Team</span>
              <select value={team} onChange={(event) => setTeam(event.target.value)}>
                <option>All teams</option>
                {teamNames.map((name) => <option key={name}>{name}</option>)}
              </select>
            </label>
          </div>

          <DataFreshness schedule period={period === 'all' ? undefined : period as SeasonPeriod} />
          {loading && <div className="data-state panel">Loading the inaugural-season schedule…</div>}
          {error && <div className="data-state panel">{error}</div>}
          {!loading && !error && Object.entries(grouped).map(([date, games]) => (
            <section className="schedule-day" key={date}>
              <h2>{formatGameDate(games[0].start)}</h2>
              <div className="schedule-grid">
                {games.map((game) => <GameCard key={game.id} game={game} />)}
              </div>
            </section>
          ))}
          {!loading && !error && Object.keys(grouped).length === 0 && (
            <div className="data-state panel">No games match those filters.</div>
          )}

          {data && (
            <p className="data-source">
              Source: <a href={data.schedule.source.url} target="_blank" rel="noopener noreferrer">{data.schedule.source.label}</a>.
              Times shown in Eastern Time. Schedule records are checked and normalized by She&rsquo;s On First.
            </p>
          )}
        </div>
      </section>
    </>
  )
}
