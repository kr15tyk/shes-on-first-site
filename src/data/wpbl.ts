import { createContext, useContext, useSyncExternalStore } from 'react'

export type Team = {
  id: string
  name: string
  abbr: string
}

export type SeasonPeriod = 'regular' | 'postseason'
export const periodLabels = { regular: 'Regular season', postseason: 'Postseason' }

export type Game = {
  period?: SeasonPeriod
  id: string
  start: string
  rawStart: string
  status: 'Final' | 'Live' | 'Upcoming'
  venue: string
  homeTeam: Team
  awayTeam: Team
  homeScore: number | null
  awayScore: number | null
}

export type BattingLeader = {
  id: string
  slug: string
  name: string
  team: string
  teamAbbr: string
  position: string
  g: number
  pa: number
  ab: number
  avg: number
  obp: number
  slg: number
  ops: number
  hr: number
  rbi: number
  bb: number
  sb: number
  rank: number
}

export type PitchingLeader = {
  id: string
  slug: string
  name: string
  team: string
  teamAbbr: string
  position: string
  g: number
  ip: string
  era: number
  whip: number
  so: number
  bb: number
  h: number
  rank: number
}

export type PlayerBattingStats = Omit<BattingLeader, 'rank'> & {
  r: number
  h: number
  doubles: number
  triples: number
  bb: number
  so: number
}

export type PlayerPitchingStats = Omit<PitchingLeader, 'rank' | 'era' | 'whip'> & {
  era: number | null
  whip: number | null
  er: number
}

export type PlayerSeasonRecord = {
  id: string
  slug: string
  name: string
  team: string
  teamAbbr: string
  position: string
  batting: PlayerBattingStats | null
  pitching: PlayerPitchingStats | null
}

type Source = { label: string; url: string }

export type WpblData = {
  periods?: Record<SeasonPeriod, { gameIds: string[]; leaders: WpblData['leaders']; players: WpblData['players'] }>
  schedule: {
    source: Source
    fetchedAt: string
    timeZone: string
    timeAdjustmentMinutes: number
    games: Game[]
  }
  leaders: {
    source: Source
    fetchedAt: string
    throughDate: string
    qualifications: {
      batting: string
      pitching: string
      note: string
    }
    batting: BattingLeader[]
    pitching: PitchingLeader[]
  }
  players: {
    source: Source
    fetchedAt: string
    throughDate: string
    method: string
    players: PlayerSeasonRecord[]
  }
  manifest: {
    source: Source
    fetchedAt: string
    throughDate: string
    timeZone: string
    transformations: string[]
    quality: {
      feedGames: number
      publishedGames: number
      duplicateOrPlaceholderGamesRemoved: number
      completedGames: number
      verifiedBoxscores: number
      boxscoreErrors: string[]
    }
  }
}

const livePath = '/data/wpbl/snapshot.json'
type View = { data: WpblData | null; error: string }
const initial: View = { data: null, error: '' }

// All mounted tables and freshness notices switch snapshots together.
function createFeed(path: string) {
  const listeners = new Set<() => void>()
  let view = initial
  let pending = false
  let timer: ReturnType<typeof setInterval>
  let lastCheck = 0
  async function refresh() {
    if (pending || (view.data && (path !== livePath || Date.now() - lastCheck < 60_000))) return
    pending = true
    try {
      const response = await fetch(path, { cache: 'no-store', signal: AbortSignal.timeout(20000) })
      if (!response.ok) throw new Error('The inaugural-season data could not be loaded.')
      const data = await response.json()
      if (data.schemaVersion !== 1 || !data.schedule?.games || !data.players?.players || !data.leaders || !data.manifest ||
        (path === livePath && (!data.periods?.regular || !data.periods?.postseason))) {
        throw new Error('The season snapshot is unavailable. Please try again later.')
      }
      lastCheck = Date.now()
      view = { data, error: '' }
    } catch (reason) {
      view = { data: view.data, error: view.data ? 'Refresh failed. Showing the last available snapshot.' :
        reason instanceof Error ? reason.message : 'Unable to load season data.' }
    } finally {
      pending = false
      listeners.forEach(notify => notify())
    }
  }
  function whenVisible() { if (!document.hidden) void refresh() }
  function subscribe(notify: () => void) {
    listeners.add(notify)
    if (listeners.size === 1) {
      void refresh()
      if (path === livePath) {
        timer = setInterval(whenVisible, 5 * 60_000)
        document.addEventListener('visibilitychange', whenVisible)
      }
    }
    return () => {
      listeners.delete(notify)
      if (!listeners.size && path === livePath) {
        clearInterval(timer)
        document.removeEventListener('visibilitychange', whenVisible)
      }
    }
  }
  return { subscribe, read: () => view }
}

const feeds = new Map<string, ReturnType<typeof createFeed>>()
export const SnapshotContext = createContext<WpblData | null>(null)

export function useWpblData(path = livePath) {
  const snapshot = useContext(SnapshotContext)
  if (!feeds.has(path)) feeds.set(path, createFeed(path))
  const feed = feeds.get(path)!
  const client = useSyncExternalStore(feed.subscribe, feed.read, () => initial)
  const data = path === livePath && snapshot ? snapshot : client.data
  return { data, error: client.error, loading: !data && !client.error }
}

export const formatGameDate = (value: string, options?: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    ...options,
  }).format(new Date(value))

export const formatGameTime = (value: string) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(new Date(value))

export const formatThroughDate = (value: string) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(new Date(`${value}T12:00:00Z`))

export const formatRate = (value: number) => value.toFixed(3).replace(/^0/, '')

export function usePeriodData(period: SeasonPeriod) {
  const result = useWpblData()
  const selected = result.data?.periods?.[period]
  return { ...result,
    data: selected && result.data ? { ...result.data, leaders: selected.leaders, players: selected.players } : null,
    error: result.error || (result.data && !selected ? 'Separate regular-season and postseason statistics are not available in this snapshot yet.' : ''),
  }
}
