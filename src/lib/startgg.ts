import type { ManagedEventChoice, ManagedTournament, TournamentImport } from './importTypes'
import { getStartggToken } from './importTokens'
import {
  applyStartggCharacters,
  assignStartggStandings,
  STARTGG_SETS_FALLBACK_QUERY,
  STARTGG_SETS_QUERY,
  STARTGG_STANDINGS_FALLBACK_QUERY,
  STARTGG_STANDINGS_QUERY,
  startggEventIsTeam,
  type StartggSetsEvent,
  type StartggStandingsEvent,
} from './startggStandings'

export { getStartggToken, setStartggToken } from './importTokens'
export type { ImportedPlayer } from './importTypes'

type StartggAdminEvent = {
  id?: number
  name?: string
  slug?: string
  numEntrants?: number | null
  videogame?: { name?: string | null } | null
}

type StartggAdminTournament = {
  id?: number
  name?: string
  slug?: string
  startAt?: number | null
  events?: StartggAdminEvent[] | null
}

const STARTGG_ADMIN_QUERY = `
query MyAdminTournaments {
  currentUser {
    tournaments(query: { perPage: 20, filter: { tournamentView: ADMIN } }) {
      nodes {
        id
        name
        slug
        startAt
        events { id name slug numEntrants videogame { name } }
      }
    }
  }
}
`

const STARTGG_MINE_QUERY = `
query MyTournaments {
  currentUser {
    tournaments(query: { perPage: 20 }) {
      nodes {
        id
        name
        slug
        startAt
        events { id name slug numEntrants videogame { name } }
      }
    }
  }
}
`

function startggEventUrl(tournamentSlug: string, eventSlug: string): string {
  const eventPath = eventSlug.includes('tournament/')
    ? eventSlug.replace(/^\/+/, '')
    : `${tournamentSlug.replace(/\/+$/, '')}/event/${eventSlug.replace(/^\/+/, '')}`
  return `https://www.start.gg/${eventPath.replace(/^\/+/, '')}`
}

function formatUnixDate(seconds: number | null | undefined): string {
  if (!seconds) return ''
  const date = new Date(seconds * 1000)
  if (Number.isNaN(date.getTime())) return ''
  return date.toISOString().slice(0, 10)
}

async function startggCurrentUserTournaments(query: string): Promise<StartggAdminTournament[]> {
  const token = getStartggToken()
  if (!token) throw new Error('请先填写 start.gg Token')
  const res = await fetch('/api/startgg', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ query }),
  })
  if (!res.ok) throw new Error(`start.gg 请求失败（${res.status}）`)
  const body = (await res.json()) as {
    data?: { currentUser?: { tournaments?: { nodes?: StartggAdminTournament[] | null } | null } | null }
    errors?: Array<{ message: string }>
  }
  if (body.errors?.length) throw new Error(body.errors[0].message)
  if (!body.data?.currentUser) throw new Error('start.gg Token 无效，或该账号没有可查询的赛事')
  return body.data.currentUser.tournaments?.nodes ?? []
}

function eventDetail(event: StartggAdminEvent): string {
  const game = event.videogame?.name?.trim()
  const count = event.numEntrants && event.numEntrants > 0 ? `${event.numEntrants} 人` : ''
  return [game, count].filter(Boolean).join(' · ')
}

function sameName(a: string, b: string): boolean {
  const norm = (value: string) =>
    value
      .normalize('NFKD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fff]+/g, '')
  const left = norm(a)
  return left !== '' && left === norm(b)
}

/** 列出当前 Token 账号管理的 start.gg 赛事。一场赛事下的项目放在 events 里。 */
export async function listMyStartggTournaments(): Promise<ManagedTournament[]> {
  let nodes: StartggAdminTournament[]
  try {
    nodes = await startggCurrentUserTournaments(STARTGG_ADMIN_QUERY)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    if (/tournamentView|ADMIN/i.test(message)) {
      nodes = await startggCurrentUserTournaments(STARTGG_MINE_QUERY)
    } else {
      throw err
    }
  }
  const tournaments: ManagedTournament[] = []
  for (const tournament of nodes) {
    const tournamentSlug = tournament.slug?.trim() || ''
    if (!tournamentSlug) continue
    const title = tournament.name?.trim() || 'start.gg 赛事'
    const when = formatUnixDate(tournament.startAt)
    const events: ManagedEventChoice[] = []
    for (const event of tournament.events ?? []) {
      const eventSlug = event.slug?.trim()
      if (!eventSlug) continue
      events.push({
        id: `startgg-${event.id ?? eventSlug}`,
        title: event.name?.trim() || '未命名项目',
        detail: eventDetail(event),
        url: startggEventUrl(tournamentSlug, eventSlug),
      })
    }
    if (events.length === 0) continue
    const only = events.length === 1 ? events[0] : null
    const gamePart = only?.detail.split(' · ')[0] ?? ''
    const showEventName =
      !!only && only.title !== title && only.title !== '未命名项目' && !sameName(only.title, gamePart)
    const extra =
      events.length > 1
        ? `${events.length} 个项目`
        : [showEventName ? only?.title : '', only?.detail ?? ''].filter(Boolean).join(' · ')
    tournaments.push({
      id: `startgg-t-${tournament.id ?? tournamentSlug}`,
      source: 'startgg',
      title,
      detail: [when, extra].filter(Boolean).join(' · '),
      events,
    })
  }
  return tournaments
}

export function parseEventSlug(input: string): string {
  const raw = input.trim()
  const match = raw.match(/tournament\/[^/?#]+\/event\/[^/?#]+/i)
  if (match) return match[0].replace(/\/+$/, '')
  if (raw.startsWith('tournament/')) return raw.replace(/\/+$/, '')
  throw new Error('请粘贴 start.gg 赛事链接，例如 https://www.start.gg/tournament/.../event/...')
}

export type StartggImport = TournamentImport

async function gql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const token = getStartggToken()
  const res = await fetch('/api/startgg', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ query, variables }),
  })
  if (!res.ok) throw new Error(`start.gg 请求失败（${res.status}）`)
  const body = (await res.json()) as {
    data?: Record<string, T | null>
    errors?: Array<{ message: string }>
  }
  if (body.errors?.length) throw new Error(body.errors[0].message)
  const event = body.data?.event
  if (!event) throw new Error('找不到该赛事，请检查链接或 API Token')
  return event
}

export async function importStartggTop8(slugOrUrl: string): Promise<TournamentImport> {
  const slug = parseEventSlug(slugOrUrl)
  let event: StartggStandingsEvent
  try {
    event = await gql<StartggStandingsEvent>(STARTGG_STANDINGS_QUERY, { slug })
  } catch {
    event = await gql<StartggStandingsEvent>(STARTGG_STANDINGS_FALLBACK_QUERY, { slug })
  }

  const rawNodes = event.standings?.nodes ?? []
  const isTeam = startggEventIsTeam(event, rawNodes)
  const { players, idBySlot, memberParticipantIds } = assignStartggStandings(rawNodes, isTeam)

  const ids = [...new Set(idBySlot.values())]
  if (ids.length) {
    try {
      let setEvent: StartggSetsEvent
      try {
        setEvent = await gql<StartggSetsEvent>(STARTGG_SETS_QUERY, { slug, ids })
      } catch {
        setEvent = await gql<StartggSetsEvent>(STARTGG_SETS_FALLBACK_QUERY, { slug })
      }
      applyStartggCharacters(players, idBySlot, memberParticipantIds, setEvent.sets)
    } catch {
      // 角色是附加信息，名次导入失败才算失败
    }
  }

  const date = event.startAt
    ? new Date(event.startAt * 1000).toISOString().slice(0, 10)
    : ''

  return {
    source: 'startgg',
    tournamentName: event.tournament?.name ?? event.name,
    eventName: event.name,
    date,
    videogameName: event.videogame?.name ?? '',
    numEntrants: event.numEntrants,
    isTeam,
    players,
  }
}

/** @deprecated 使用 importStartggTop8 */
export const importTop8 = importStartggTop8
