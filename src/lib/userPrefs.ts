import type { Top8Doc } from '../types'

/** 预设保存的是版式和外观，不包含赛事名称和选手名单。 */
export const PRESET_SETTING_KEYS = [
  'posterLocale',
  'headerStyleId',
  'extraCharStyleId',
  'extraCharLayout',
  'playerIdStyleId',
  'playerIdLayout',
  'titleFontId',
  'playerFontId',
  'rankFontId',
  'defaultBoxStyle',
  'gameCode',
  'packId',
  'layoutId',
  'customLayout',
  'accent',
  'background',
  'backgroundImageDataUrl',
  'backgroundDim',
  'playerBoxOpacity',
  'showCredits',
  'showExtraCharNames',
  'globalArtScale',
  'logoDataUrl',
  'layoutOverrides',
] as const

export type PresetSettingKey = (typeof PRESET_SETTING_KEYS)[number]
export type PresetSettings = Pick<Top8Doc, PresetSettingKey>

export type PosterPreset = {
  id: string
  name: string
  updatedAt: string
  settings: PresetSettings
  /** 导入到这个游戏时自动使用该预设。每个游戏最多一个预设。 */
  linkedGameCode: string
}

export type UserPrefs = {
  startggToken: string
  challongeApiKey: string
  parryggApiKey: string
  favoriteGameCodes: string[]
  presets: PosterPreset[]
}

const MAX_PRESETS = 40
const MAX_FAVORITES = 40

export function emptyUserPrefs(): UserPrefs {
  return {
    startggToken: '',
    challongeApiKey: '',
    parryggApiKey: '',
    favoriteGameCodes: [],
    presets: [],
  }
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

export function capturePresetSettings(doc: Top8Doc): PresetSettings {
  const picked = {} as PresetSettings
  for (const key of PRESET_SETTING_KEYS) {
    ;(picked as Record<string, unknown>)[key] = doc[key]
  }
  return JSON.parse(JSON.stringify(picked)) as PresetSettings
}

export function normalizeUserPrefs(raw: unknown): UserPrefs {
  const source = raw && typeof raw === 'object' ? (raw as Partial<UserPrefs>) : {}
  const favoriteGameCodes = Array.isArray(source.favoriteGameCodes)
    ? [...new Set(source.favoriteGameCodes.filter((code): code is string => typeof code === 'string' && code.trim() !== ''))].slice(0, MAX_FAVORITES)
    : []
  const seenGames = new Set<string>()
  const presets = Array.isArray(source.presets)
    ? source.presets
        .map((item) => {
          if (!item || typeof item !== 'object') return null
          const row = item as Partial<PosterPreset>
          const name = asString(row.name).trim().slice(0, 40)
          const id = asString(row.id).trim()
          if (!name || !id || !row.settings || typeof row.settings !== 'object') return null
          let linkedGameCode = asString(row.linkedGameCode).trim().slice(0, 40)
          if (linkedGameCode && seenGames.has(linkedGameCode)) linkedGameCode = ''
          if (linkedGameCode) seenGames.add(linkedGameCode)
          return {
            id: id.slice(0, 80),
            name,
            updatedAt: asString(row.updatedAt) || new Date(0).toISOString(),
            settings: row.settings,
            linkedGameCode,
          }
        })
        .filter((item): item is PosterPreset => Boolean(item))
        .slice(0, MAX_PRESETS)
    : []
  return {
    startggToken: asString(source.startggToken).trim(),
    challongeApiKey: asString(source.challongeApiKey).trim(),
    parryggApiKey: asString(source.parryggApiKey).trim(),
    favoriteGameCodes,
    presets,
  }
}

type PrefsListener = (prefs: UserPrefs) => void

let memory: UserPrefs | null = null
let loading: Promise<UserPrefs> | null = null
let writing: Promise<void> = Promise.resolve()
const listeners = new Set<PrefsListener>()

function emit(prefs: UserPrefs) {
  for (const listener of listeners) listener(prefs)
}

export function subscribeUserPrefs(listener: PrefsListener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function loadUserPrefs(): Promise<UserPrefs> {
  if (memory) return Promise.resolve(memory)
  if (loading) return loading
  loading = (async () => {
    let loaded = emptyUserPrefs()
    try {
      const res = await fetch('/api/prefs')
      if (res.ok) loaded = normalizeUserPrefs(await res.json())
    } catch {
      loaded = emptyUserPrefs()
    }
    if (!memory) memory = loaded
    return memory
  })().finally(() => {
    loading = null
  })
  return loading
}

function queueWrite(snapshot: UserPrefs) {
  writing = writing
    .then(async () => {
      await fetch('/api/prefs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(snapshot),
      })
    })
    .catch(() => {})
}

export function presetForGame(presets: PosterPreset[], gameCode: string): PosterPreset | undefined {
  const code = gameCode.trim()
  if (!code) return undefined
  return presets.find((preset) => preset.linkedGameCode === code)
}

/** 把游戏关联到这个预设，并取消其他预设对该游戏的关联。 */
export function assignPresetGame(presets: PosterPreset[], presetId: string, gameCode: string): PosterPreset[] {
  const code = gameCode.trim()
  return presets.map((preset) => {
    if (preset.id === presetId) return { ...preset, linkedGameCode: code }
    if (code && preset.linkedGameCode === code) return { ...preset, linkedGameCode: '' }
    return preset
  })
}

export function clearPresetGame(presets: PosterPreset[], presetId: string): PosterPreset[] {
  return presets.map((preset) => (preset.id === presetId ? { ...preset, linkedGameCode: '' } : preset))
}

export function updateUserPrefs(partial: Partial<UserPrefs>): void {
  void loadUserPrefs().then(() => {
    const next = normalizeUserPrefs({ ...(memory ?? emptyUserPrefs()), ...partial })
    memory = next
    queueWrite(next)
    emit(next)
  })
}
