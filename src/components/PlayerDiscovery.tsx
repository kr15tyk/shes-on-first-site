import { Link } from 'react-router-dom'
import { allPlayers, Player } from '../data/players'
import profiles from '../data/editorialProfiles.json'
import boards from '../data/leaderboards.json'
import Seo from './Seo'

const origin = 'https://shesonfirst.com'
const roster = origin + '/inaugural-60'
const positions: Record<string, string> = {
  P: 'pitcher', C: 'catcher', IF: 'infielder', OF: 'outfielder', SS: 'shortstop',
  '1B': 'first baseman', '2B': 'second baseman', '3B': 'third baseman',
  LF: 'left fielder', CF: 'center fielder', UTL: 'utility player',
}

export const displayName = (p: Player) => profiles[p.slug as keyof typeof profiles]?.name ?? p.name
export const teamId = (team: string) => roster + '#' + team.toLowerCase().split(' ').join('-')
export function person(p: Player) {
  const url = roster + '/' + p.slug
  return {
    '@type': 'Person', '@id': url + '#player', name: displayName(p), url,
    jobTitle: p.position.split('/').map(code => positions[code] || code).join(' and '),
    memberOf: { '@type': 'SportsTeam', '@id': teamId(p.team), name: p.team, sport: 'Baseball' },
  }
}

export function PlayerHeading({ player }: { player: Player }) {
  const profile = profiles[player.slug as keyof typeof profiles]
  const entity = person(player)
  const { name, url } = entity
  const title = name + (profile ? ' Stats & Profile' : ' Stats') + ' | ' + player.team + ' | WPBL'
  const description = name + ', ' + player.team + ' ' + entity.jobTitle + '. ' +
    (profile ? 'Read her baseball story and career timeline. ' : '') +
    'Explore 2026 WPBL regular-season and postseason statistics from official box scores.'
  const crumbs = [["She's On First", origin + '/'], ['The Inaugural 60', roster], [name, url]]
  return <>
    <Seo title={title} description={description} path={'/inaugural-60/' + player.slug}
      type="profile" noindex={profile?.published === false}
      structuredData={{ '@context': 'https://schema.org', '@type': 'ProfilePage', name, url,
        description, mainEntity: entity, breadcrumb: {
          '@type': 'BreadcrumbList', itemListElement: crumbs.map(([label, item], i) =>
            ({ '@type': 'ListItem', position: i + 1, name: label, item })),
        } }} />
    <nav aria-label="Breadcrumb" className="container player-trail">
      <Link to="/">Home</Link><span aria-hidden="true">/</span>
      <Link to="/inaugural-60">The Inaugural 60</Link><span aria-hidden="true">/</span>
      <span aria-current="page">{name}</span>
    </nav>
  </>
}

export function PlayerLinks({ player }: { player: Player }) {
  const team = allPlayers.filter(p => p.team === player.team)
  const index = team.indexOf(player)
  return <section className="container player-related">
    <h2>More from the {player.team}</h2>
    <ul>{[1,2,3].map(offset => {
      const p = team[(index + offset) % team.length]
      return <li key={p.slug}><Link to={'/inaugural-60/' + p.slug}>{displayName(p)}</Link> · {p.position}</li>
    })}</ul>
    <h2>2026 WPBL leaderboards</h2>
    <ul>{boards.map(b => <li key={b.path}><Link to={b.path}>{b.label}</Link></li>)}</ul>
  </section>
}
