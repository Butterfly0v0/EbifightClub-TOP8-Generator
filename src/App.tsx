import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import {
  characterUrl,
  fetchCatalog,
  fetchGameCharacters,
  fetchPackConfig,
  matchImportedGame,
  packImagePaths,
  prefetchPaths,
  skinCount,
} from './lib/assets'
import { LAYOUTS, LAYOUT_LIST, builtInLayoutDocDefaults, resolveDocLayout, resolveLayoutAccent } from './lib/layouts'
import { loadLayoutLibrary } from './lib/layoutStorage'
import { HEADER_STYLE_LIST, HEADER_STYLES } from './lib/headers'
import { resolveLayout } from './lib/layoutMetrics'
import {
  EXTRA_CHAR_STYLE_LIST,
  EXTRA_CHAR_STYLES,
  PLAYER_ID_STYLE_LIST,
  PLAYER_ID_STYLES,
} from './lib/slotStyles'
import { MAX_PLAYER_CHARACTERS } from './lib/extraCharLayout'
import {
  DEFAULT_IMAGE_FOCUS_X,
  DEFAULT_IMAGE_FOCUS_Y,
  defaultImageFocus,
} from './lib/characterArt'
import { ensureLayoutTexts } from './lib/layoutElements'
import { effectivePosterSettings, layoutSettingsFromDef, type LayoutFieldOverrides } from './lib/layoutDefaults'
import { ExtraCharLayoutEditor, PlayerIdLayoutEditor } from './components/SlotStyleConfigEditor'
import { collectImages, renderTop8 } from './lib/render'
import {
  EXPORT_RESOLUTIONS,
  exportPixelSize,
  loadExportResolution,
  saveExportResolution,
  type ExportResolutionId,
} from './lib/exportResolution'
import { buildTop8TweetText, copyTextToClipboard, downloadTweetText } from './lib/top8Tweet'
import { rankLabel } from './lib/rank'
import { saveUserImage } from './lib/userAssets'
import { ensureFontsLoaded, waitForFonts } from './lib/fonts'
import FontPicker from './components/FontPicker'
import BoxStyleEditor from './components/BoxStyleEditor'
import EditorSection from './components/EditorSection'
import { defaultDoc, loadDocForGame, saveDoc } from './lib/storage'
import { listMyChallongeTournaments } from './lib/challonge'
import {
  getChallongeApiKey,
  getParryggApiKey,
  getStartggToken,
  setChallongeApiKey,
  setParryggApiKey,
  setStartggToken,
} from './lib/importTokens'
import type { ManagedEventChoice, ManagedTournament } from './lib/importTypes'
import { listMyStartggTournaments } from './lib/startgg'
import {
  assignPresetGame,
  capturePresetSettings,
  clearPresetGame,
  loadUserPrefs,
  presetForGame,
  subscribeUserPrefs,
  updateUserPrefs,
  type PosterPreset,
} from './lib/userPrefs'
import { playerSlotsFromImport } from './lib/buildDocFromImport'
import { detectImportSource, importTournament } from './lib/tournamentImport'
import { MAX_TEAM_MEMBERS, seedTeamMembers } from './lib/teamMode'
import type { ImportSource } from './lib/importTypes'
import LayoutEditor from './components/LayoutEditor'
import CustomImageFocus from './components/CustomImageFocus'
import GameAssetPickerModal from './components/GameAssetPickerModal'
import type { GameSwitchMode } from './components/GameAssetPickerModal'
import { applyTheme, resolveInitialTheme, setStoredTheme, type UiTheme } from './lib/theme'
import type {
  BuiltInLayoutId,
  Catalog,
  CharacterDef,
  CharacterPick,
  CustomLayoutDef,
  GameMeta,
  ExtraCharStyleId,
  HeaderStyleId,
  LayoutId,
  PlayerIdStyleId,
  PackConfig,
  PlayerSlot,
  PosterLocale,
  TeamMember,
  Top8Doc,
} from './types'

export default function App() {
  const [doc, setDoc] = useState<Top8Doc>(() => defaultDoc())
  const [docReady, setDocReady] = useState(false)
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [characters, setCharacters] = useState<CharacterDef[]>([])
  const [pack, setPack] = useState<PackConfig | null>(null)
  /** pack 配置实际对应的 packId，避免切换时用旧 prefix 拼新路径 */
  const [packBoundId, setPackBoundId] = useState<string | null>(null)
  const [status, setStatus] = useState('正在加载 StreamHelperAssets 目录…')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [images, setImages] = useState<Map<string, HTMLImageElement>>(new Map())
  const [prefetch, setPrefetch] = useState({ done: 0, total: 0, running: false })
  const prefetchedPackKeys = useRef(new Set<string>())
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [exportResolution, setExportResolution] = useState<ExportResolutionId>(loadExportResolution)
  const [importUrl, setImportUrl] = useState('')
  const [startggToken, setStartggTokenState] = useState(getStartggToken)
  const [challongeKey, setChallongeKeyState] = useState(getChallongeApiKey)
  const [prefsReady, setPrefsReady] = useState(false)
  const [favoriteGameCodes, setFavoriteGameCodes] = useState<string[]>([])
  const [presets, setPresets] = useState<PosterPreset[]>([])
  const [presetName, setPresetName] = useState('')
  const [presetLinkId, setPresetLinkId] = useState<string | null>(null)
  const [presetLinkPending, setPresetLinkPending] = useState<{ presetId: string; gameCode: string } | null>(null)
  const [presetUnlinkId, setPresetUnlinkId] = useState<string | null>(null)
  const [importConfirmOpen, setImportConfirmOpen] = useState(false)
  const [importConfirmLabel, setImportConfirmLabel] = useState('')
  const [managedOpen, setManagedOpen] = useState(false)
  const [managedSource, setManagedSource] = useState<'startgg' | 'challonge' | null>(null)
  const [managedTournaments, setManagedTournaments] = useState<ManagedTournament[]>([])
  const [managedTournament, setManagedTournament] = useState<ManagedTournament | null>(null)
  const [managedError, setManagedError] = useState('')
  const [listing, setListing] = useState<'startgg' | 'challonge' | null>(null)
  const tokensTouched = useRef(false)
  const tokenRef = useRef({ startgg: getStartggToken(), challonge: getChallongeApiKey() })
  tokenRef.current = { startgg: startggToken, challonge: challongeKey }
  const [uiTheme, setUiTheme] = useState<UiTheme>(() => {
    const theme = resolveInitialTheme()
    applyTheme(theme)
    return theme
  })
  const [layoutEditorOpen, setLayoutEditorOpen] = useState(false)
  const [layoutLibrary, setLayoutLibrary] = useState<CustomLayoutDef[]>([])
  const [gamePickerOpen, setGamePickerOpen] = useState(false)
  const detectedSource = useMemo(() => detectImportSource(importUrl), [importUrl])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const disk = await loadUserPrefs()
      if (cancelled) return
      const typed = tokenRef.current
      const merged = {
        ...disk,
        startggToken: tokensTouched.current
          ? typed.startgg.trim()
          : disk.startggToken || getStartggToken(),
        challongeApiKey: tokensTouched.current
          ? typed.challonge.trim()
          : disk.challongeApiKey || getChallongeApiKey(),
        parryggApiKey: disk.parryggApiKey || getParryggApiKey(),
      }
      if (!tokensTouched.current) {
        setStartggTokenState(merged.startggToken)
        setChallongeKeyState(merged.challongeApiKey)
        setStartggToken(merged.startggToken)
        setChallongeApiKey(merged.challongeApiKey)
      }
      setParryggApiKey(merged.parryggApiKey)
      updateUserPrefs(merged)
      setPresets(merged.presets)
      setFavoriteGameCodes(merged.favoriteGameCodes)
      setPrefsReady(true)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => subscribeUserPrefs((prefs) => {
    setFavoriteGameCodes(prefs.favoriteGameCodes)
    setPresets(prefs.presets)
  }), [])

  useEffect(() => {
    if (!prefsReady) return
    const handle = window.setTimeout(() => {
      const startgg = startggToken.trim()
      const challonge = challongeKey.trim()
      setStartggToken(startgg)
      setChallongeApiKey(challonge)
      updateUserPrefs({ startggToken: startgg, challongeApiKey: challonge })
    }, 400)
    return () => window.clearTimeout(handle)
  }, [startggToken, challongeKey, prefsReady])

  const refreshLayoutLibrary = () => {
    void loadLayoutLibrary(doc.gameCode).then(setLayoutLibrary)
  }

  const toggleUiTheme = () => {
    const next: UiTheme = uiTheme === 'dark' ? 'light' : 'dark'
    setUiTheme(next)
    setStoredTheme(next)
  }

  const sourceLabel = (source: ImportSource | null) => {
    if (source === 'startgg') return 'start.gg'
    if (source === 'challonge') return 'Challonge'
    if (source === 'parrygg') return 'parry.gg'
    return null
  }

  const game = catalog?.[doc.gameCode] ?? null
  const favoriteGames = useMemo(
    () =>
      favoriteGameCodes
        .map((code) => catalog?.[code])
        .filter((item): item is NonNullable<typeof item> => Boolean(item)),
    [catalog, favoriteGameCodes],
  )
  const activePackMeta = game?.packs.find((p) => p.id === doc.packId) ?? game?.packs[0] ?? null
  const baseLayout = useMemo(() => resolveDocLayout(doc), [doc.layoutId, doc.customLayout])
  const posterSettings = useMemo(() => effectivePosterSettings(doc), [doc])
  const layout = useMemo(
    () => resolveLayout(baseLayout, doc.headerStyleId),
    [baseLayout, doc.headerStyleId],
  )

  useEffect(() => {
    if (!docReady) return
    void saveDoc(doc).then((warn) => {
      if (warn) setError(warn)
    })
  }, [doc, docReady])

  useEffect(() => {
    let cancelled = false
    fetchCatalog()
      .then(async (c) => {
        if (cancelled) return
        setCatalog(c)
        setStatus(`已加载 ${Object.keys(c).length} 款游戏素材`)
        const code = c[doc.gameCode] ? doc.gameCode : c.sf6 ? 'sf6' : Object.keys(c)[0]
        const [loaded, layouts] = await Promise.all([
          loadDocForGame(code),
          loadLayoutLibrary(code),
        ])
        if (cancelled) return
        setDoc(loaded)
        setLayoutLibrary(layouts)
        setDocReady(true)
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e))
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!game) return
    let cancelled = false
    const packId = game.packs.some((p) => p.id === doc.packId)
      ? doc.packId
      : (game.packs[0]?.id ?? 'full')
    if (packId !== doc.packId) {
      setDoc((d) => ({ ...d, packId }))
      return
    }
    setBusy(true)
    Promise.all([fetchGameCharacters(game.code), fetchPackConfig(game, packId)])
      .then(([chars, packCfg]) => {
        if (cancelled) return
        setCharacters(chars)
        setPack(packCfg)
        setPackBoundId(packId)
        setError('')
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e))
      })
      .finally(() => {
        if (!cancelled) setBusy(false)
      })
    return () => {
      cancelled = true
    }
  }, [game, doc.packId])

  useEffect(() => {
    if (!game || !pack || characters.length === 0 || packBoundId !== doc.packId) return
    const packKey = `${game.code}:${doc.packId}`
    const paths = packImagePaths(game, doc.packId, pack, characters)

    if (prefetchedPackKeys.current.has(packKey)) {
      setPrefetch({ done: paths.length, total: paths.length, running: false })
      return
    }

    let cancelled = false
    // 先让画布立绘加载，再后台全量缓存，避免切换素材包时抢带宽
    const run = () => {
      if (cancelled) return
      setPrefetch({ done: 0, total: paths.length, running: true })
      void prefetchPaths(paths, (done, total) => {
        if (!cancelled) setPrefetch({ done, total, running: done < total })
      }).then(() => {
        if (cancelled) return
        prefetchedPackKeys.current.add(packKey)
        setPrefetch((p) => ({ ...p, running: false }))
      })
    }

    let idleHandle: number | undefined
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined
    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      idleHandle = window.requestIdleCallback(run, { timeout: 1200 })
    } else {
      timeoutHandle = setTimeout(run, 250)
    }

    return () => {
      cancelled = true
      if (idleHandle != null && typeof window !== 'undefined' && 'cancelIdleCallback' in window) {
        window.cancelIdleCallback(idleHandle)
      }
      if (timeoutHandle != null) clearTimeout(timeoutHandle)
    }
  }, [game, pack, characters, doc.packId, packBoundId])

  useEffect(() => {
    ensureFontsLoaded(doc.titleFontId, doc.playerFontId, doc.rankFontId)
  }, [doc.titleFontId, doc.playerFontId, doc.rankFontId])

  useEffect(() => {
    if (!pack || packBoundId !== doc.packId) return
    let cancelled = false
    collectImages(doc, game, pack, baseLayout).then((map) => {
      if (!cancelled) setImages(map)
    })
    return () => {
      cancelled = true
    }
  }, [doc, game, pack, baseLayout, packBoundId])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let cancelled = false
    const draw = () => {
      if (!cancelled) renderTop8(ctx, doc, layout, pack, images, characters)
    }
    draw()
    void waitForFonts([doc.titleFontId, doc.playerFontId, doc.rankFontId]).then(draw)
    document.fonts.addEventListener('loadingdone', draw)
    return () => {
      cancelled = true
      document.fonts.removeEventListener('loadingdone', draw)
    }
  }, [doc, layout, pack, images, characters])

  const patch = useCallback((partial: Partial<Top8Doc>) => {
    setDoc((d) => ({ ...d, ...partial }))
  }, [])

  const onGameAssetConfirm = useCallback(
    (nextCode: string, nextPackId: string, _mode: GameSwitchMode) => {
      if (nextCode === doc.gameCode) {
        if (nextPackId !== doc.packId) patch({ packId: nextPackId })
        return
      }
      void (async () => {
        if (docReady) await saveDoc(doc)
        const [loaded, layouts] = await Promise.all([
          loadDocForGame(nextCode),
          loadLayoutLibrary(nextCode),
        ])
        const gameMeta = catalog?.[nextCode]
        const validPack =
          gameMeta?.packs.some((p) => p.id === nextPackId)
            ? nextPackId
            : gameMeta?.packs.find((p) => p.id === 'full')?.id ?? gameMeta?.packs[0]?.id ?? 'full'
        setDoc({ ...loaded, packId: validPack })
        setLayoutLibrary(layouts)
        setDocReady(true)
        setStatus(`已切换至 ${gameMeta?.name ?? nextCode}`)
      })()
    },
    [catalog, doc, docReady, patch],
  )

  const patchWithLayoutOverride = useCallback(
    (override: keyof LayoutFieldOverrides, partial: Partial<Top8Doc>) => {
      setDoc((d) => ({
        ...d,
        ...partial,
        layoutOverrides: { ...d.layoutOverrides, [override]: true },
      }))
    },
    [],
  )

  const patchPlayer = (index: number, partial: Partial<PlayerSlot>) => {
    setDoc((d) => ({
      ...d,
      players: d.players.map((p, i) => (i === index ? { ...p, ...partial } : p)),
    }))
  }

  const runImport = async () => {
    setImportConfirmOpen(false)
    setError('')
    setBusy(true)
    try {
      const result = await importTournament(importUrl)
      const matchedGame = catalog ? matchImportedGame(catalog, result) : undefined
      const nextGame = matchedGame ?? game
      let chars = characters
      if (matchedGame && matchedGame.code !== doc.gameCode) {
        chars = await fetchGameCharacters(matchedGame.code)
        setCharacters(chars)
        void loadLayoutLibrary(matchedGame.code).then(setLayoutLibrary)
      }
      const players = playerSlotsFromImport(result.players, chars)
      const linked = matchedGame ? presetForGame(presets, matchedGame.code) : undefined
      setDoc((d) => {
        const gameCode = nextGame?.code ?? d.gameCode
        let packId = nextGame && nextGame.code !== d.gameCode ? 'full' : d.packId
        if (linked && matchedGame && linked.settings.gameCode === matchedGame.code) {
          const wanted = linked.settings.packId
          if (matchedGame.packs.some((item) => item.id === wanted)) packId = wanted
        }
        return {
          ...d,
          ...(linked?.settings ?? {}),
          tournamentName: result.tournamentName || d.tournamentName,
          subtitle: result.eventName || d.subtitle,
          date: result.date || d.date,
          numEntrants:
            result.numEntrants != null && result.numEntrants > 0
              ? String(result.numEntrants)
              : d.numEntrants,
          gameCode,
          packId,
          teamMode: result.isTeam,
          players,
        }
      })
      const filled = players.filter((p) => p.tag).length
      const from = sourceLabel(result.source) ?? '赛事'
      const charHint = result.isTeam
        ? '已按组队赛生成：每个名次并排显示队员立绘，角色来自近期对局，可手动修正。'
        : result.source === 'startgg'
          ? '角色来自近期对局，可手动修正。'
          : '请手动核对/填写角色。'
      const gameHint =
        matchedGame && matchedGame.code !== doc.gameCode
          ? `已切换至 ${matchedGame.name} 素材。`
          : ''
      const presetHint = linked ? `已自动使用预设「${linked.name}」。` : ''
      setStatus(
        `已从 ${from} 导入 ${filled} ${result.isTeam ? '支队伍' : '名选手'}${result.numEntrants ? `（赛事 ${result.numEntrants} 人）` : ''}。${gameHint}${presetHint}${charHint}`,
      )
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const onImport = (e: FormEvent) => {
    e.preventDefault()
    if (!importUrl.trim() || busy) return
    setImportConfirmLabel('')
    setImportConfirmOpen(true)
  }

  const closeManaged = () => {
    setManagedOpen(false)
    setManagedTournament(null)
  }

  const listManaged = async (source: 'startgg' | 'challonge') => {
    setManagedOpen(true)
    setManagedSource(source)
    setManagedTournament(null)
    setManagedTournaments([])
    setManagedError('')
    setListing(source)
    try {
      const tournaments =
        source === 'startgg' ? await listMyStartggTournaments() : await listMyChallongeTournaments()
      setManagedTournaments(tournaments)
      if (tournaments.length === 0) {
        setManagedError(source === 'startgg' ? '这个 start.gg 账号下没有可导入的赛事' : '这个 Challonge 账号下没有赛事')
      }
    } catch (err: unknown) {
      setManagedTournaments([])
      setManagedError(err instanceof Error ? err.message : String(err))
    } finally {
      setListing(null)
    }
  }

  const fillManagedEvent = (tournament: ManagedTournament, event: ManagedEventChoice) => {
    if (busy) return
    setImportUrl(event.url)
    const label =
      event.title && event.title !== tournament.title ? `${tournament.title} · ${event.title}` : tournament.title
    setImportConfirmLabel(label)
    closeManaged()
    setImportConfirmOpen(true)
  }

  const chooseManagedTournament = (tournament: ManagedTournament) => {
    if (tournament.events.length > 1) {
      setManagedTournament(tournament)
      return
    }
    const event = tournament.events[0]
    if (event) fillManagedEvent(tournament, event)
  }

  useEffect(() => {
    if (!managedOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (managedTournament) setManagedTournament(null)
      else closeManaged()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [managedOpen, managedTournament])

  const savePreset = () => {
    const name = presetName.trim()
    if (!name) return
    const existing = presets.find((preset) => preset.name === name)
    const nextPreset: PosterPreset = {
      id: existing?.id ?? `preset-${Date.now().toString(36)}`,
      name,
      updatedAt: new Date().toISOString(),
      settings: capturePresetSettings(doc),
      linkedGameCode: existing?.linkedGameCode ?? '',
    }
    const next = existing
      ? presets.map((preset) => (preset.id === existing.id ? nextPreset : preset))
      : [nextPreset, ...presets].slice(0, 40)
    setPresets(next)
    updateUserPrefs({ presets: next })
    setStatus(`已保存预设「${name}」`)
  }

  const applyPreset = async (preset: PosterPreset) => {
    const settings = preset.settings
    if (docReady && settings.gameCode && settings.gameCode !== doc.gameCode) {
      await saveDoc(doc)
      const layouts = await loadLayoutLibrary(settings.gameCode)
      setLayoutLibrary(layouts)
    }
    setDoc((current) => ({
      ...current,
      ...settings,
      tournamentName: current.tournamentName,
      subtitle: current.subtitle,
      date: current.date,
      numEntrants: current.numEntrants,
      teamMode: current.teamMode,
      players: current.players,
    }))
    setStatus(`已加载预设「${preset.name}」。赛事名称和选手名单保持不变。`)
  }

  const removePreset = (id: string) => {
    const next = presets.filter((preset) => preset.id !== id)
    setPresets(next)
    updateUserPrefs({ presets: next })
  }

  const gameLabel = (code: string) => catalog?.[code]?.name ?? code

  const confirmPresetLink = () => {
    if (!presetLinkPending) return
    const next = assignPresetGame(presets, presetLinkPending.presetId, presetLinkPending.gameCode)
    const name = presets.find((preset) => preset.id === presetLinkPending.presetId)?.name ?? '预设'
    setPresets(next)
    updateUserPrefs({ presets: next })
    setPresetLinkPending(null)
    setStatus(`已将预设「${name}」关联到「${gameLabel(presetLinkPending.gameCode)}」`)
  }

  const confirmPresetUnlink = () => {
    if (!presetUnlinkId) return
    const current = presets.find((preset) => preset.id === presetUnlinkId)
    const next = clearPresetGame(presets, presetUnlinkId)
    setPresets(next)
    updateUserPrefs({ presets: next })
    setPresetUnlinkId(null)
    setStatus(current ? `已取消预设「${current.name}」的游戏关联` : '已取消关联')
  }

  const onLogo = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    void saveUserImage(file, {
      maxEdge: 800,
      quality: 0.9,
      mime: 'image/png',
      prefix: 'logo',
      gameCode: doc.gameCode,
    })
      .then((url) => patch({ logoDataUrl: url }))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
    e.target.value = ''
  }

  const onBackground = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    void saveUserImage(file, { maxEdge: 1920, quality: 0.84, prefix: 'bg', gameCode: doc.gameCode })
      .then((url) => patchWithLayoutOverride('background', { backgroundImageDataUrl: url }))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
    e.target.value = ''
  }

  const renderExportCanvas = (posterLocale?: 'en') => {
    const size = exportPixelSize(layout.width, layout.height, exportResolution)
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('无法创建导出画布')
    ctx.setTransform(size.scale, 0, 0, size.scale, 0, 0)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    renderTop8(
      ctx,
      posterLocale ? { ...doc, posterLocale } : doc,
      layout,
      pack,
      images,
      characters,
    )
    return { canvas, size }
  }

  const downloadCanvas = (canvas: HTMLCanvasElement, localeTag: string, sizeLabel: string) => {
    return new Promise<void>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new Error('导出 PNG 失败'))
          return
        }
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        const safe = (doc.tournamentName || 'top8').replace(/[\\/:*?"<>|]+/g, '_')
        link.download = `${safe}-TOP8-${sizeLabel}${localeTag}.png`
        link.href = url
        link.click()
        window.setTimeout(() => URL.revokeObjectURL(url), 1500)
        resolve()
      }, 'image/png')
    })
  }

  const exportPng = async () => {
    await waitForFonts([doc.titleFontId, doc.playerFontId, doc.rankFontId])
    const { canvas, size } = renderExportCanvas()
    await downloadCanvas(canvas, doc.posterLocale === 'en' ? '-EN' : '', size.label)
    setStatus(`已导出 ${size.label}（${size.width}×${size.height}）`)
  }

  /** 不改预览语言，离屏渲染英文版并下载 */
  const exportEnglishPng = async () => {
    await waitForFonts([doc.titleFontId, doc.playerFontId, doc.rankFontId])
    const { canvas, size } = renderExportCanvas('en')
    await downloadCanvas(canvas, '-EN', size.label)
    setStatus(`已导出英文 ${size.label}（${size.width}×${size.height}）`)
  }

  const exportTweetText = async () => {
    const text = buildTop8TweetText(doc, characters)
    try {
      await copyTextToClipboard(text)
      setStatus('TOP8 推文已复制到剪贴板')
    } catch {
      downloadTweetText(text, doc.tournamentName)
      setStatus('无法写入剪贴板，已改为下载 .txt')
    }
  }

  const applyCustomLayout = (custom: CustomLayoutDef) => {
    const layout = ensureLayoutTexts(custom)
    patch({
      layoutId: 'custom',
      customLayout: layout,
      ...layoutSettingsFromDef(layout),
      accent: resolveLayoutAccent(layout),
    })
    setLayoutEditorOpen(false)
    refreshLayoutLibrary()
    setStatus(`已应用自定义布局「${layout.name}」`)
  }

  const layoutSelectValue =
    doc.layoutId === 'custom' && doc.customLayout
      ? `custom:${doc.customLayout.id}`
      : doc.layoutId

  const onLayoutSelect = (value: string) => {
    if (value.startsWith('lib:')) {
      const id = value.slice(4)
      const found = layoutLibrary.find((l) => l.id === id)
      if (found) applyCustomLayout(found)
      return
    }
    if (value.startsWith('custom:')) return
    const layoutId = value as LayoutId
    if (!LAYOUTS[layoutId as keyof typeof LAYOUTS]) return
    patch(builtInLayoutDocDefaults(layoutId as BuiltInLayoutId))
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">EbifightClub</p>
          <h1>TOP8 Generator</h1>
        </div>
        <div className="topbar-actions">
          <button
            type="button"
            className="ghost"
            onClick={toggleUiTheme}
            title={uiTheme === 'dark' ? '切换到白天模式' : '切换到夜晚模式'}
            aria-label={uiTheme === 'dark' ? '切换到白天模式' : '切换到夜晚模式'}
          >
            {uiTheme === 'dark' ? '白天' : '夜晚'}
          </button>
          <button type="button" className="ghost" onClick={() => setLayoutEditorOpen(true)}>
            布局编辑器
          </button>
          <button type="button" className="ghost" onClick={() => setDoc(defaultDoc(doc.gameCode))}>
            重置
          </button>
          <button type="button" className="ghost" onClick={() => void exportTweetText()}>
            导出推文
          </button>
          <label className="export-res">
            分辨率
            <select
              aria-label="导出分辨率"
              value={exportResolution}
              onChange={(e) => {
                const next = e.target.value as ExportResolutionId
                setExportResolution(next)
                saveExportResolution(next)
              }}
            >
              {EXPORT_RESOLUTIONS.map((item) => {
                const size = exportPixelSize(layout.width, layout.height, item.id)
                return (
                  <option key={item.id} value={item.id}>
                    {item.label} {size.width}×{size.height}
                  </option>
                )
              })}
            </select>
          </label>
          <button type="button" className="ghost" onClick={() => void exportEnglishPng()} disabled={busy}>
            导出英文 PNG
          </button>
          <button type="button" className="primary" onClick={() => void exportPng()} disabled={busy}>
            导出 PNG
          </button>
        </div>
      </header>

      <main className="workspace">
        <section className="panel editor">
          <div className="editor-sections">
            <EditorSection title="赛事信息">
              <label>
                比赛名称
                <input
                  value={doc.tournamentName}
                  onChange={(e) => patch({ tournamentName: e.target.value })}
                />
              </label>
              <label>
                副标题
                <input value={doc.subtitle} onChange={(e) => patch({ subtitle: e.target.value })} />
              </label>
              <div className="row">
                <label>
                  参赛人数
                  <input
                    inputMode="numeric"
                    placeholder="如 32"
                    value={doc.numEntrants}
                    onChange={(e) => patch({ numEntrants: e.target.value.replace(/[^\d]/g, '') })}
                  />
                </label>
                <label>
                  日期
                  <input value={doc.date} onChange={(e) => patch({ date: e.target.value })} />
                </label>
              </div>
              <label>
                海报语言（预览）
                <select
                  value={doc.posterLocale}
                  onChange={(e) => patch({ posterLocale: e.target.value as PosterLocale })}
                >
                  <option value="zh">{doc.teamMode ? '中文 · N 队伍' : '中文 · N 参赛者'}</option>
                  <option value="en">{doc.teamMode ? 'English · N teams' : 'English · N participants'}</option>
                </select>
              </label>
              <p className="hint">也可直接点右上角「导出英文 PNG」，无需切换预览语言。</p>
            </EditorSection>

            <EditorSection title="游戏与素材">
              <button
                type="button"
                className="game-asset-picker-trigger"
                onClick={() => setGamePickerOpen(true)}
                disabled={!catalog}
              >
                <span className="game-asset-picker-thumb-wrap">
                  {doc.gameCode ? (
                    <img
                      className="game-asset-picker-thumb"
                      src={`/api/sha/games/${doc.gameCode}/base_files/logo.png`}
                      alt=""
                      onError={(e) => {
                        e.currentTarget.style.display = 'none'
                      }}
                    />
                  ) : null}
                </span>
                <span className="game-asset-picker-copy">
                  <span className="game-asset-picker-game">{game?.name ?? doc.gameCode}</span>
                  <span className="game-asset-picker-pack">{activePackMeta?.name ?? doc.packId}</span>
                </span>
                <span className="game-asset-picker-action">更换</span>
              </button>
              {favoriteGames.length > 0 ? (
                <div className="fav-game-row" aria-label="收藏的游戏">
                  {favoriteGames.map((item) => (
                    <button
                      key={item.code}
                      type="button"
                      className={`fav-game-chip${item.code === doc.gameCode ? ' current' : ''}`}
                      onClick={() => {
                        const packId =
                          item.code === doc.gameCode
                            ? doc.packId
                            : (item.packs.find((packMeta) => packMeta.id === 'full')?.id ??
                              item.packs[0]?.id ??
                              'full')
                        onGameAssetConfirm(item.code, packId, 'archive')
                      }}
                    >
                      {item.name}
                    </button>
                  ))}
                </div>
              ) : null}
              <p className="hint">点击选择游戏与素材包。在列表里点星标可加入收藏，方便下次直接切换。</p>
            </EditorSection>

            <EditorSection title="预设" defaultOpen={false}>
              <p className="hint">
                保存当前版式、配色、背景、Logo 和全局立绘大小。加载预设时会保留现在的赛事名称和选手名单。关联游戏后，导入该游戏的赛事会自动使用这个预设；每个游戏只能关联一个预设。
              </p>
              <label>
                预设名称
                <input
                  value={presetName}
                  placeholder="例如 周赛斗魂"
                  onChange={(e) => setPresetName(e.target.value)}
                />
              </label>
              <button type="button" className="ghost" disabled={!presetName.trim()} onClick={savePreset}>
                保存当前设置
              </button>
              {presets.length === 0 ? (
                <p className="hint">还没有预设。</p>
              ) : (
                <div className="preset-list">
                  {presets.map((preset) => (
                    <div key={preset.id} className="preset-row">
                      <div className="preset-row-top">
                        <span className="preset-name">{preset.name}</span>
                        <span className="preset-link">
                          {preset.linkedGameCode
                            ? `已关联 ${gameLabel(preset.linkedGameCode)}`
                            : '未关联游戏'}
                        </span>
                      </div>
                      <div className="preset-row-actions">
                        <button type="button" className="ghost tiny" onClick={() => void applyPreset(preset)}>
                          加载
                        </button>
                        <button
                          type="button"
                          className="ghost tiny"
                          disabled={!catalog}
                          onClick={() => {
                            setGamePickerOpen(false)
                            setPresetLinkPending(null)
                            setPresetLinkId(preset.id)
                          }}
                        >
                          关联游戏
                        </button>
                        {preset.linkedGameCode ? (
                          <button type="button" className="ghost tiny" onClick={() => setPresetUnlinkId(preset.id)}>
                            取消关联
                          </button>
                        ) : null}
                        <button type="button" className="ghost tiny danger" onClick={() => removePreset(preset.id)}>
                          删除
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </EditorSection>

            <EditorSection title="版式">
              <label>
                布局
                <select value={layoutSelectValue} onChange={(e) => onLayoutSelect(e.target.value)}>
                  <optgroup label="内置模板">
                    {LAYOUT_LIST.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </optgroup>
                  {doc.layoutId === 'custom' && doc.customLayout ? (
                    <optgroup label="当前自定义">
                      <option value={`custom:${doc.customLayout.id}`}>
                        {doc.customLayout.name}
                      </option>
                    </optgroup>
                  ) : null}
                  {layoutLibrary.length > 0 ? (
                    <optgroup label="我的布局库">
                      {layoutLibrary.map((l) => (
                        <option key={l.id} value={`lib:${l.id}`}>
                          {l.name}
                        </option>
                      ))}
                    </optgroup>
                  ) : null}
                </select>
              </label>
              <div className="layout-actions">
                <button
                  type="button"
                  className="ghost"
                  onClick={() => {
                    refreshLayoutLibrary()
                    setLayoutEditorOpen(true)
                  }}
                >
                  {doc.layoutId === 'custom' ? '编辑当前布局' : '打开布局编辑器'}
                </button>
              </div>
              <label>
                标题栏
                <select
                  value={doc.headerStyleId}
                  onChange={(e) => patch({ headerStyleId: e.target.value as HeaderStyleId })}
                >
                  {HEADER_STYLE_LIST.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </select>
              </label>
              <p className="hint">
                {doc.layoutId === 'custom' && doc.customLayout
                  ? doc.customLayout.description || '自定义布局'
                  : LAYOUTS[doc.layoutId as keyof typeof LAYOUTS]?.description ?? ''}
                {' · '}
                {HEADER_STYLES[doc.headerStyleId].description}
              </p>
              {doc.layoutId !== 'custom' &&
              LAYOUTS[doc.layoutId as keyof typeof LAYOUTS]?.recommendedHeaderStyleId &&
              doc.headerStyleId !==
                LAYOUTS[doc.layoutId as keyof typeof LAYOUTS]?.recommendedHeaderStyleId ? (
                <p className="hint">
                  建议搭配标题栏「
                  {HEADER_STYLES[LAYOUTS[doc.layoutId as keyof typeof LAYOUTS]!.recommendedHeaderStyleId!].name}
                  」
                </p>
              ) : null}
            </EditorSection>

            <EditorSection title="选手框装饰" defaultOpen={false}>
              <div className="row">
                <label>
                  副选角色
                  <select
                    value={posterSettings.extraCharStyleId}
                    onChange={(e) =>
                      patchWithLayoutOverride('extraChar', {
                        extraCharStyleId: e.target.value as ExtraCharStyleId,
                      })
                    }
                  >
                    {EXTRA_CHAR_STYLE_LIST.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  选手 ID
                  <select
                    value={posterSettings.playerIdStyleId}
                    onChange={(e) =>
                      patchWithLayoutOverride('playerId', {
                        playerIdStyleId: e.target.value as PlayerIdStyleId,
                      })
                    }
                  >
                    {PLAYER_ID_STYLE_LIST.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <p className="hint">
                {EXTRA_CHAR_STYLES[posterSettings.extraCharStyleId].description}
                {' · '}
                {PLAYER_ID_STYLES[posterSettings.playerIdStyleId].description}
              </p>
              <label className="check">
                <input
                  type="checkbox"
                  checked={doc.showExtraCharNames}
                  onChange={(e) => patch({ showExtraCharNames: e.target.checked })}
                />
                在 ID 下方显示副角色名
              </label>
              {posterSettings.extraCharStyleId === 'custom' ? (
                <ExtraCharLayoutEditor
                  value={posterSettings.extraCharLayout}
                  onChange={(extraCharLayout) => patchWithLayoutOverride('extraChar', { extraCharLayout })}
                />
              ) : null}
              {posterSettings.playerIdStyleId === 'custom' ? (
                <PlayerIdLayoutEditor
                  value={posterSettings.playerIdLayout}
                  onChange={(playerIdLayout) => patchWithLayoutOverride('playerId', { playerIdLayout })}
                />
              ) : null}
              <div className="row">
                <FontPicker
                  label="标题字体"
                  value={doc.titleFontId}
                  onChange={(titleFontId) => patch({ titleFontId })}
                />
                <FontPicker
                  label="选手字体"
                  value={doc.playerFontId}
                  onChange={(playerFontId) => patch({ playerFontId })}
                />
              </div>
              <FontPicker
                label="名次标签字体"
                value={doc.rankFontId}
                onChange={(rankFontId) => patch({ rankFontId })}
              />
              <label className="dim">
                全局立绘缩放 {Math.round((doc.globalArtScale ?? 1) * 100)}%
                <input
                  type="range"
                  min={50}
                  max={200}
                  step={5}
                  value={Math.round((doc.globalArtScale ?? 1) * 100)}
                  onChange={(e) => patch({ globalArtScale: Number(e.target.value) / 100 })}
                />
              </label>
              <p className="hint">统一调整所有选手立绘大小；单个角色可在选手编辑中单独微调。</p>
              <BoxStyleEditor
                label="选手框全局默认"
                value={doc.defaultBoxStyle}
                onChange={(defaultBoxStyle) => patch({ defaultBoxStyle })}
                showExtra
                gameCode={doc.gameCode}
                onError={setError}
              />
              <p className="hint">可在布局编辑器中为每个名次区域单独设置框体主题与装饰图。</p>
            </EditorSection>

            <EditorSection title="配色与背景" defaultOpen={false}>
              <div className="row-3">
                <label>
                  强调色
                  <input type="color" value={doc.accent} onChange={(e) => patch({ accent: e.target.value })} />
                </label>
                <label>
                  背景色
                  <input
                    type="color"
                    value={posterSettings.background}
                    onChange={(e) => patchWithLayoutOverride('background', { background: e.target.value })}
                  />
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={doc.showCredits}
                    onChange={(e) => patch({ showCredits: e.target.checked })}
                  />
                  显示素材来源
                </label>
              </div>
              <label className="dim">
                选手框底色 {Math.round(doc.playerBoxOpacity * 100)}%
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(doc.playerBoxOpacity * 100)}
                  onChange={(e) => patch({ playerBoxOpacity: Number(e.target.value) / 100 })}
                />
              </label>
              <p className="hint">0% 完全透出海报背景，100% 为深色底。</p>
              <label>
                自定义背景图
                <input type="file" accept="image/*" onChange={onBackground} />
              </label>
              {posterSettings.backgroundImageDataUrl ? (
                <div className="upload-actions">
                  <label className="dim">
                    背景暗化 {Math.round(posterSettings.backgroundDim * 100)}%
                    <input
                      type="range"
                      min={0}
                      max={80}
                      value={Math.round(posterSettings.backgroundDim * 100)}
                      onChange={(e) =>
                        patchWithLayoutOverride('background', {
                          backgroundDim: Number(e.target.value) / 100,
                        })
                      }
                    />
                  </label>
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => patchWithLayoutOverride('background', { backgroundImageDataUrl: '' })}
                  >
                    清除背景图
                  </button>
                </div>
              ) : (
                <p className="hint">未上传时用背景色；上传后铺满画面并可调节暗化。自定义布局可在布局编辑器中设置默认背景。</p>
              )}
              <label>
                自定义 Logo
                <input type="file" accept="image/*" onChange={onLogo} />
              </label>
              {posterSettings.logoDataUrl && doc.logoDataUrl ? (
                <button type="button" className="ghost" onClick={() => patch({ logoDataUrl: '' })}>
                  清除 Logo
                </button>
              ) : null}
            </EditorSection>

            <EditorSection title="选手">
              <label className="check">
                <input
                  type="checkbox"
                  checked={doc.teamMode}
                  onChange={(e) => {
                    const teamMode = e.target.checked
                    setDoc((d) => ({
                      ...d,
                      teamMode,
                      players: teamMode
                        ? d.players.map((p) =>
                            p.members && p.members.length > 0
                              ? p
                              : { ...p, members: seedTeamMembers(p) },
                          )
                        : d.players,
                    }))
                  }}
                />
                组队赛模式
              </label>
              <p className="hint">
                打开后，当前所有模板都会在每个名次框里并排画队员立绘，队名显示在名条上。导入组队赛时会自动打开。
              </p>
              <div className="players">
                {doc.players.map((player, index) => (
                  <PlayerEditor
                    key={index}
                    player={player}
                    characters={characters}
                    pack={pack}
                    game={game}
                    packId={doc.packId}
                    gameCode={doc.gameCode}
                    teamMode={doc.teamMode}
                    onChange={(partial) => patchPlayer(index, partial)}
                  />
                ))}
              </div>
            </EditorSection>
          </div>
        </section>

        <section className="preview-wrap">
          <div className="panel import-panel">
            <h2>赛事导入</h2>
            <p className="hint">
              支持 start.gg / Challonge / parry.gg。粘贴链接后自动识别来源
              {detectedSource ? `（当前：${sourceLabel(detectedSource)}）` : ''}。
            </p>
            <form className="import" onSubmit={(e) => void onImport(e)}>
              <input
                placeholder="粘贴赛事链接（start.gg / Challonge / parry.gg）"
                value={importUrl}
                onChange={(e) => setImportUrl(e.target.value)}
              />
              <button type="submit" className="primary" disabled={busy || !importUrl.trim()}>
                导入 TOP8
              </button>
            </form>
            <div className="row">
              <label>
                start.gg Token（可选）
                <input
                  type="password"
                  value={startggToken}
                  placeholder="限额时填写"
                  onChange={(e) => {
                    tokensTouched.current = true
                    setStartggTokenState(e.target.value)
                    setStartggToken(e.target.value.trim())
                  }}
                />
              </label>
              <label>
                Challonge API Key
                <input
                  type="password"
                  value={challongeKey}
                  placeholder="导入 Challonge 时必填"
                  onChange={(e) => {
                    tokensTouched.current = true
                    setChallongeKeyState(e.target.value)
                    setChallongeApiKey(e.target.value.trim())
                  }}
                />
              </label>
            </div>
            <div className="managed-actions">
              <button
                type="button"
                className="ghost tiny"
                disabled={listing !== null || !startggToken.trim()}
                onClick={() => void listManaged('startgg')}
              >
                {listing === 'startgg' ? '查询中…' : '我的 start.gg 赛事'}
              </button>
              <button
                type="button"
                className="ghost tiny"
                disabled={listing !== null || !challongeKey.trim()}
                onClick={() => void listManaged('challonge')}
              >
                {listing === 'challonge' ? '查询中…' : '我的 Challonge 赛事'}
              </button>
            </div>
            <p className="hint">
              Challonge 需已完赛；parry.gg 请用 standings 链接（…/_standings），无需 Key。填写的 Key 会记在本机数据目录，下次打开仍然有效。
            </p>
          </div>

          <div className="preview-meta">
            <span>{status}</span>
            {busy ? <span className="pill">加载中</span> : null}
          </div>
          {error ? <p className="error">{error}</p> : null}
          <div className="preview-frame">
            <canvas ref={canvasRef} width={layout.width} height={layout.height} />
          </div>
          <div className="cdn-row">
            <span>
              {prefetch.total
                ? prefetch.running
                  ? `正在缓存本包素材 ${prefetch.done}/${prefetch.total}`
                  : `本包素材已缓存 ${prefetch.done}/${prefetch.total}`
                : '素材来自'}
            </span>
            <a
              href="https://github.com/joaorb64/StreamHelperAssets"
              target="_blank"
              rel="noreferrer"
            >
              StreamHelperAssets
            </a>
          </div>
        </section>
      </main>

      {catalog ? (
        <GameAssetPickerModal
          open={gamePickerOpen}
          catalog={catalog}
          initialGameCode={doc.gameCode}
          initialPackId={doc.packId}
          title="选择游戏素材"
          onClose={() => setGamePickerOpen(false)}
          onConfirm={onGameAssetConfirm}
          onFavoritesChange={setFavoriteGameCodes}
        />
      ) : null}

      {catalog && presetLinkId ? (
        <GameAssetPickerModal
          open
          catalog={catalog}
          initialGameCode={presets.find((preset) => preset.id === presetLinkId)?.linkedGameCode || doc.gameCode}
          initialPackId={doc.packId}
          title="关联游戏"
          onClose={() => setPresetLinkId(null)}
          onConfirm={(gameCode) => {
            const presetId = presetLinkId
            const preset = presets.find((item) => item.id === presetId)
            if (!preset) return
            if (preset.linkedGameCode === gameCode) {
              setStatus(`预设「${preset.name}」已经关联了「${gameLabel(gameCode)}」`)
              return
            }
            setPresetLinkPending({ presetId, gameCode })
          }}
          onFavoritesChange={setFavoriteGameCodes}
        />
      ) : null}

      {layoutEditorOpen && catalog ? (
        <LayoutEditor
          gameCode={doc.gameCode}
          catalog={catalog}
          initial={
            doc.layoutId === 'custom' && doc.customLayout
              ? { ...doc.customLayout, slots: doc.customLayout.slots.map((s) => ({ ...s })) }
              : null
          }
          accent={doc.accent}
          onApply={applyCustomLayout}
          onClose={() => {
            setLayoutEditorOpen(false)
            refreshLayoutLibrary()
          }}
        />
      ) : null}

      {managedOpen ? (
        <div
          className="confirm-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeManaged()
          }}
        >
          <div
            className="managed-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="managed-picker-title"
          >
            <div className="managed-dialog-head">
              {managedTournament ? (
                <button type="button" className="ghost tiny" onClick={() => setManagedTournament(null)}>
                  返回
                </button>
              ) : null}
              <h3 id="managed-picker-title">
                {managedTournament
                  ? managedTournament.title
                  : managedSource === 'challonge'
                    ? '我的 Challonge 赛事'
                    : '我的 start.gg 赛事'}
              </h3>
              <button type="button" className="ghost tiny" onClick={closeManaged}>
                关闭
              </button>
            </div>
            {managedTournament ? (
              <p className="hint managed-dialog-hint">选择要导入的项目</p>
            ) : (
              <p className="hint managed-dialog-hint">点一场赛事即可导入。有多个项目时再选择具体项目。</p>
            )}
            {listing ? <p className="hint">查询中…</p> : null}
            {managedError ? <p className="error">{managedError}</p> : null}
            {!listing && !managedError && !managedTournament ? (
              <div className="managed-list" role="list">
                {managedTournaments.map((tournament) => (
                  <button
                    key={tournament.id}
                    type="button"
                    className="managed-item"
                    onClick={() => chooseManagedTournament(tournament)}
                  >
                    <span className="managed-item-main">
                      <span className="managed-item-title">{tournament.title}</span>
                      {tournament.detail ? <span className="managed-item-detail">{tournament.detail}</span> : null}
                    </span>
                    {tournament.events.length > 1 ? <span className="managed-item-more">选择项目</span> : null}
                  </button>
                ))}
              </div>
            ) : null}
            {!listing && managedTournament ? (
              <div className="managed-list" role="list">
                {managedTournament.events.map((event) => (
                  <button
                    key={event.id}
                    type="button"
                    className="managed-item"
                    onClick={() => fillManagedEvent(managedTournament, event)}
                  >
                    <span className="managed-item-main">
                      <span className="managed-item-title">{event.title}</span>
                      {event.detail ? <span className="managed-item-detail">{event.detail}</span> : null}
                    </span>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {presetLinkPending ? (
        <div
          className="confirm-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPresetLinkPending(null)
          }}
        >
          <div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="preset-link-title">
            <h3 id="preset-link-title">确认关联游戏</h3>
            <p className="confirm-target">
              {gameLabel(presetLinkPending.gameCode)}
            </p>
            <p>
              {(() => {
                const preset = presets.find((item) => item.id === presetLinkPending.presetId)
                const displaced = presets.find(
                  (item) =>
                    item.id !== presetLinkPending.presetId && item.linkedGameCode === presetLinkPending.gameCode,
                )
                const previous =
                  preset?.linkedGameCode && preset.linkedGameCode !== presetLinkPending.gameCode
                    ? gameLabel(preset.linkedGameCode)
                    : ''
                return [
                  `将预设「${preset?.name ?? ''}」关联到这个游戏。`,
                  previous ? `此预设当前关联的是「${previous}」，确认后会改过来。` : '',
                  displaced ? `预设「${displaced.name}」已关联这个游戏，确认后会取消它的关联。` : '',
                  '每个游戏只能关联一个预设。',
                ]
                  .filter(Boolean)
                  .join('')
              })()}
            </p>
            <div className="confirm-actions">
              <button type="button" className="ghost" onClick={() => setPresetLinkPending(null)}>
                取消
              </button>
              <button type="button" className="primary" onClick={confirmPresetLink}>
                确认关联
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {presetUnlinkId ? (
        <div
          className="confirm-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPresetUnlinkId(null)
          }}
        >
          <div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="preset-unlink-title">
            <h3 id="preset-unlink-title">取消关联</h3>
            <p>
              {(() => {
                const preset = presets.find((item) => item.id === presetUnlinkId)
                const gameName = preset?.linkedGameCode ? gameLabel(preset.linkedGameCode) : '当前游戏'
                return `取消预设「${preset?.name ?? ''}」与「${gameName}」的关联？之后导入这个游戏不会再自动使用该预设。`
              })()}
            </p>
            <div className="confirm-actions">
              <button type="button" className="ghost" onClick={() => setPresetUnlinkId(null)}>
                返回
              </button>
              <button type="button" className="primary" onClick={confirmPresetUnlink}>
                取消关联
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {importConfirmOpen ? (
        <div
          className="confirm-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setImportConfirmOpen(false)
          }}
        >
          <div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="import-confirm-title">
            <h3 id="import-confirm-title">确认导入赛事</h3>
            {importConfirmLabel ? <p className="confirm-target">{importConfirmLabel}</p> : null}
            <p>
              {importConfirmLabel ? '即将导入上面这场赛事。' : '即将按这条链接导入。'}
              导入会覆盖当前赛事名称、日期、人数和选手信息，已经填好的内容会被替换。
            </p>
            <div className="confirm-actions">
              <button type="button" className="ghost" onClick={() => setImportConfirmOpen(false)}>
                取消
              </button>
              <button type="button" className="primary" onClick={() => void runImport()}>
                继续导入
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

/** 名次可选 1–8，并保留导入后落在这个范围外的当前值。 */
function placementChoices(current: number): number[] {
  const base = [1, 2, 3, 4, 5, 6, 7, 8]
  if (!Number.isFinite(current) || base.includes(current)) return base
  return [...base, current].sort((a, b) => a - b)
}

function pickArtSrc(
  pick: CharacterPick | undefined,
  game: GameMeta | null,
  packId: string,
  pack: PackConfig | null,
): string {
  if (pick?.customImageDataUrl) return pick.customImageDataUrl
  if (game && pack && pick?.codename) return characterUrl(game, packId, pack, pick.codename, pick.skin)
  return ''
}

function PlayerEditor({
  player,
  characters,
  pack,
  game,
  packId,
  gameCode,
  teamMode,
  onChange,
}: {
  player: PlayerSlot
  characters: CharacterDef[]
  pack: PackConfig | null
  game: GameMeta | null
  packId: string
  gameCode: string
  teamMode: boolean
  onChange: (partial: Partial<PlayerSlot>) => void
}) {
  const setChar = (index: number, pick: CharacterPick | null) => {
    const next = [...player.characters]
    if (!pick) next.splice(index, 1)
    else next[index] = pick
    onChange({
      characters: next.filter((c) => c?.codename || c?.customImageDataUrl),
    })
  }

  const onCustomArt = (index: number, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const current = player.characters[index]
    void saveUserImage(file, { maxEdge: 1400, quality: 0.86, prefix: 'char', gameCode })
      .then((url) => {
        setChar(index, {
          codename: current?.codename ?? '',
          skin: current?.skin ?? 0,
          customImageDataUrl: url,
          artScale: current?.artScale,
          imageFocusX: DEFAULT_IMAGE_FOCUS_X,
          imageFocusY: DEFAULT_IMAGE_FOCUS_Y,
        })
      })
      .catch(() => {
        /* ignore decode errors here; parent status shows elsewhere if needed */
      })
    e.target.value = ''
  }

  const summaryName = [player.prefix.trim(), player.tag.trim()].filter(Boolean).join('  ')

  return (
    <details className="player" open>
      <summary className="player-summary">
        <span className="player-summary-rank">{rankLabel(player.placement)}</span>
        <span className={`player-summary-tag${summaryName ? '' : ' empty'}`}>
          {summaryName || (teamMode ? '未填队名' : '未填选手名')}
        </span>
      </summary>
      <div className="player-body">
      <header>
        <select
          className="player-place"
          aria-label="名次"
          value={player.placement}
          onChange={(e) => onChange({ placement: Number(e.target.value) })}
        >
          {placementChoices(player.placement).map((n) => (
            <option key={n} value={n}>
              {rankLabel(n)}
            </option>
          ))}
        </select>
        <div className="player-names">
          <input
            placeholder="战队 / 前缀"
            value={player.prefix}
            onChange={(e) => onChange({ prefix: e.target.value })}
          />
          <input
            placeholder={teamMode ? '队名' : '选手名'}
            value={player.tag}
            onChange={(e) => onChange({ tag: e.target.value })}
          />
        </div>
      </header>
      <label className="dim twitter-field">
        社交账号（所有布局名条下方显示）
        <input
          placeholder="@handle"
          value={player.twitter}
          onChange={(e) => onChange({ twitter: e.target.value })}
        />
      </label>
      {teamMode ? (
        <TeamMembersEditor
          members={player.members ?? []}
          characters={characters}
          pack={pack}
          game={game}
          packId={packId}
          gameCode={gameCode}
          onChange={(members) =>
            onChange({
              members,
              characters: members
                .flatMap((member) =>
                  member.characters.filter((c) => c.codename || c.customImageDataUrl),
                )
                .slice(0, MAX_PLAYER_CHARACTERS),
            })
          }
        />
      ) : null}
      {!teamMode ? (
      <div className="chars">
        {Array.from({ length: Math.max(1, player.characters.length) }, (_, i) => i).map((i) => {
          const current = player.characters[i]
          const skins = current?.codename && pack ? skinCount(pack, current.codename) : 1
          const hasCustom = Boolean(current?.customImageDataUrl)
          const hasArt = Boolean(hasCustom || current?.codename)
          const artScale = current?.artScale ?? 1
          return (
            <div key={i} className="char-block">
              <div className="char-row">
                <select
                  value={current?.codename ?? ''}
                  onChange={(e) => {
                    const codename = e.target.value
                    if (!codename && !current?.customImageDataUrl) {
                      setChar(i, null)
                      return
                    }
                    setChar(i, {
                      codename,
                      skin: 0,
                      customImageDataUrl: current?.customImageDataUrl,
                      artScale: current?.artScale,
                    })
                  }}
                >
                  <option value="">
                    {i === 0 ? '主选角色（素材包）' : `副选 ${i}（素材包）`}
                  </option>
                  {characters.map((c) => (
                    <option key={c.codename} value={c.codename}>
                      {c.name}
                    </option>
                  ))}
                </select>
                {current?.codename && skins > 1 ? (
                  <select
                    value={String(current.skin)}
                    onChange={(e) =>
                      setChar(i, {
                        ...current,
                        skin: Number(e.target.value),
                        imageFocusX: undefined,
                        imageFocusY: undefined,
                      })
                    }
                  >
                    {Array.from({ length: skins }, (_, s) => (
                      <option key={s} value={s}>
                        皮肤 {s + 1}
                      </option>
                    ))}
                  </select>
                ) : null}
                {i > 0 ? (
                  <button
                    type="button"
                    className="ghost tiny danger"
                    onClick={() => setChar(i, null)}
                    title="移除此副角色"
                  >
                    移除
                  </button>
                ) : null}
              </div>
              {hasArt ? (
                <label className="dim char-scale">
                  立绘缩放 {Math.round(artScale * 100)}%
                  <input
                    type="range"
                    min={50}
                    max={250}
                    step={5}
                    value={Math.round(artScale * 100)}
                    onChange={(e) =>
                      setChar(i, {
                        ...(current ?? { codename: '', skin: 0 }),
                        artScale: Number(e.target.value) / 100,
                      })
                    }
                  />
                </label>
              ) : null}
              {hasArt && pickArtSrc(current, game, packId, pack) ? (
                <CustomImageFocus
                  src={pickArtSrc(current, game, packId, pack)}
                  focusX={current?.imageFocusX}
                  focusY={current?.imageFocusY}
                  defaultFocusX={defaultImageFocus(current, pack).x}
                  defaultFocusY={defaultImageFocus(current, pack).y}
                  onChange={(imageFocusX, imageFocusY) =>
                    setChar(i, {
                      ...(current ?? { codename: '', skin: 0 }),
                      imageFocusX,
                      imageFocusY,
                    })
                  }
                  onReset={() =>
                    setChar(i, {
                      ...(current ?? { codename: '', skin: 0 }),
                      imageFocusX: hasCustom ? DEFAULT_IMAGE_FOCUS_X : undefined,
                      imageFocusY: hasCustom ? DEFAULT_IMAGE_FOCUS_Y : undefined,
                    })
                  }
                />
              ) : null}
              {hasCustom && i === 0 ? (
                <p className="custom-focus-hint">
                  {current?.codename
                    ? '自定义图作为主立绘；所选角色会作为第一个副角色显示'
                    : '自定义图作为主立绘；选择角色后，该角色会作为第一个副角色显示'}
                </p>
              ) : null}
              <div className="char-upload">
                <label className="file-btn">
                  {hasCustom ? '更换自定义图' : '上传自定义图'}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => onCustomArt(i, e)}
                  />
                </label>
                {hasCustom ? (
                  <>
                    <span className="pill soft">自定义</span>
                    <button
                      type="button"
                      className="ghost tiny"
                      onClick={() => {
                        if (!current?.codename) setChar(i, null)
                        else
                          setChar(i, {
                            codename: current.codename,
                            skin: current.skin,
                            artScale: current.artScale,
                          })
                      }}
                    >
                      清除自定义图
                    </button>
                  </>
                ) : null}
              </div>
            </div>
          )
        })}
        {player.characters.length < MAX_PLAYER_CHARACTERS ? (
          <button
            type="button"
            className="ghost add-char-btn"
            onClick={() =>
              onChange({
                characters: [...player.characters, { codename: '', skin: 0 }],
              })
            }
          >
            + 添加副角色（最多 {MAX_PLAYER_CHARACTERS - 1} 个）
          </button>
        ) : null}
      </div>
      ) : null}
      </div>
    </details>
  )
}

function TeamMembersEditor({
  members,
  characters,
  pack,
  game,
  packId,
  gameCode,
  onChange,
}: {
  members: TeamMember[]
  characters: CharacterDef[]
  pack: PackConfig | null
  game: GameMeta | null
  packId: string
  gameCode: string
  onChange: (members: TeamMember[]) => void
}) {
  const update = (index: number, partial: Partial<TeamMember>) => {
    onChange(members.map((member, i) => (i === index ? { ...member, ...partial } : member)))
  }

  const setPick = (index: number, pick: CharacterPick | null) => {
    const current = members[index]
    if (!current) return
    update(index, { characters: pick && (pick.codename || pick.customImageDataUrl) ? [pick] : [] })
  }

  return (
    <div className="team-members">
      {members.map((member, index) => {
        const pick = member.characters[0]
        const skins = pick?.codename && pack ? skinCount(pack, pick.codename) : 1
        return (
          <div key={index} className="team-member">
            <div className="team-member-head">
              <input
                placeholder={`队员 ${index + 1}`}
                value={member.tag}
                onChange={(e) => update(index, { tag: e.target.value })}
              />
              <input
                placeholder="前缀"
                value={member.prefix}
                onChange={(e) => update(index, { prefix: e.target.value })}
              />
              {members.length > 2 ? (
                <button
                  type="button"
                  className="ghost tiny danger"
                  onClick={() => onChange(members.filter((_, i) => i !== index))}
                >
                  移除
                </button>
              ) : null}
            </div>
            <div className="char-row">
              <select
                value={pick?.codename ?? ''}
                onChange={(e) => {
                  const codename = e.target.value
                  if (!codename && !pick?.customImageDataUrl) {
                    setPick(index, null)
                    return
                  }
                  setPick(index, {
                    codename,
                    skin: 0,
                    customImageDataUrl: pick?.customImageDataUrl,
                    artScale: pick?.artScale,
                  })
                }}
              >
                <option value="">队员角色</option>
                {characters.map((c) => (
                  <option key={c.codename} value={c.codename}>
                    {c.name}
                  </option>
                ))}
              </select>
              {pick?.codename && skins > 1 ? (
                <select
                  value={String(pick.skin)}
                  onChange={(e) =>
                    setPick(index, {
                      ...pick,
                      skin: Number(e.target.value),
                      imageFocusX: undefined,
                      imageFocusY: undefined,
                    })
                  }
                >
                  {Array.from({ length: skins }, (_, s) => (
                    <option key={s} value={s}>
                      皮肤 {s + 1}
                    </option>
                  ))}
                </select>
              ) : null}
            </div>
            <div className="char-upload">
              <label className="file-btn">
                {pick?.customImageDataUrl ? '更换自定义图' : '上传自定义图'}
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    e.target.value = ''
                    if (!file) return
                    void saveUserImage(file, {
                      maxEdge: 1400,
                      quality: 0.86,
                      prefix: 'char',
                      gameCode,
                    }).then((url) => {
                      setPick(index, {
                        codename: pick?.codename ?? '',
                        skin: pick?.skin ?? 0,
                        customImageDataUrl: url,
                        artScale: pick?.artScale,
                        imageFocusX: DEFAULT_IMAGE_FOCUS_X,
                        imageFocusY: DEFAULT_IMAGE_FOCUS_Y,
                      })
                    })
                  }}
                />
              </label>
              {pick?.customImageDataUrl ? (
                <button
                  type="button"
                  className="ghost tiny"
                  onClick={() => {
                    if (!pick.codename) setPick(index, null)
                    else
                      setPick(index, {
                        codename: pick.codename,
                        skin: pick.skin,
                        artScale: pick.artScale,
                      })
                  }}
                >
                  清除自定义图
                </button>
              ) : null}
            </div>
            {pick && pickArtSrc(pick, game, packId, pack) ? (
              <CustomImageFocus
                src={pickArtSrc(pick, game, packId, pack)}
                focusX={pick.imageFocusX}
                focusY={pick.imageFocusY}
                defaultFocusX={defaultImageFocus(pick, pack).x}
                defaultFocusY={defaultImageFocus(pick, pack).y}
                onChange={(imageFocusX, imageFocusY) =>
                  setPick(index, { ...pick, imageFocusX, imageFocusY })
                }
                onReset={() =>
                  setPick(index, {
                    ...pick,
                    imageFocusX: pick.customImageDataUrl ? DEFAULT_IMAGE_FOCUS_X : undefined,
                    imageFocusY: pick.customImageDataUrl ? DEFAULT_IMAGE_FOCUS_Y : undefined,
                  })
                }
              />
            ) : null}
          </div>
        )
      })}
      {members.length < MAX_TEAM_MEMBERS ? (
        <button
          type="button"
          className="ghost add-char-btn"
          onClick={() =>
            onChange([...members, { tag: '', prefix: '', twitter: '', characters: [] }])
          }
        >
          + 添加队员（最多 {MAX_TEAM_MEMBERS} 人）
        </button>
      ) : null}
    </div>
  )
}
