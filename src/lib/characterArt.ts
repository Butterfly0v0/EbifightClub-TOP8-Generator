import type { CharacterPick, PackConfig, PlayerSlot, Point } from '../types'
import { MAX_EXTRA_CHARACTERS } from './extraCharLayout'

export const DEFAULT_IMAGE_FOCUS_X = 0.5
export const DEFAULT_IMAGE_FOCUS_Y = 0.28

export function hasCharArt(ch: CharacterPick | undefined): ch is CharacterPick {
  return Boolean(ch?.customImageDataUrl || ch?.codename)
}

export function clampImageFocus(n: unknown, fallback: number): number {
  if (typeof n !== 'number' || !Number.isFinite(n)) return fallback
  return Math.max(0, Math.min(1, n))
}

export function eyesightOf(pack: PackConfig, codename: string, skin: number): Point | undefined {
  return pack.eyesights?.[codename]?.[String(skin)] ?? pack.eyesights?.[codename]?.['0']
}

function packImageSize(pack: PackConfig, codename: string, skin: number): Point | undefined {
  return pack.image_sizes?.[codename]?.[String(skin)] ?? pack.image_sizes?.[codename]?.['0']
}

export function hasImageFocusOverride(pick: CharacterPick | undefined): boolean {
  return (
    (typeof pick?.imageFocusX === 'number' && Number.isFinite(pick.imageFocusX)) ||
    (typeof pick?.imageFocusY === 'number' && Number.isFinite(pick.imageFocusY))
  )
}

/** 未手动设焦点时的默认位置：自定义图用固定值，素材包用 eyesight。 */
export function defaultImageFocus(
  pick: CharacterPick | undefined,
  pack: PackConfig | null,
): { x: number; y: number } {
  if (pick?.customImageDataUrl || !pick?.codename || !pack) {
    return { x: DEFAULT_IMAGE_FOCUS_X, y: DEFAULT_IMAGE_FOCUS_Y }
  }
  const eyes = eyesightOf(pack, pick.codename, pick.skin)
  const size = packImageSize(pack, pick.codename, pick.skin)
  if (eyes && size && size.x > 0 && size.y > 0) {
    return {
      x: clampImageFocus(eyes.x / size.x, DEFAULT_IMAGE_FOCUS_X),
      y: clampImageFocus(eyes.y / size.y, DEFAULT_IMAGE_FOCUS_Y),
    }
  }
  return { x: DEFAULT_IMAGE_FOCUS_X, y: DEFAULT_IMAGE_FOCUS_Y }
}

export function resolveImageFocus(
  pick: CharacterPick | undefined,
  pack: PackConfig | null,
): { x: number; y: number } {
  const fallback = defaultImageFocus(pick, pack)
  if (!hasImageFocusOverride(pick)) return fallback
  return {
    x: clampImageFocus(pick?.imageFocusX, fallback.x),
    y: clampImageFocus(pick?.imageFocusY, fallback.y),
  }
}

/** 自定义图、或手动调过的素材包立绘用 imageFocus；否则用素材包 eyesight。 */
export function resolvePickEyes(
  pick: CharacterPick | undefined,
  pack: PackConfig | null,
  img: { width: number; height: number },
): Point | undefined {
  if (!pick) return undefined
  if (pick.customImageDataUrl || hasImageFocusOverride(pick)) {
    const { x, y } = resolveImageFocus(pick, pack)
    return { x: img.width * x, y: img.height * y }
  }
  if (!pick.codename || !pack) return undefined
  return eyesightOf(pack, pick.codename, pick.skin)
}

/**
 * 绘制用副角色列表：主位使用自定义图且已选素材包角色时，
 * 将该角色作为第一个副角色（素材包立绘）显示。
 */
export function extraCharactersForRender(player: PlayerSlot): CharacterPick[] {
  const main = player.characters[0]
  const rest = player.characters.slice(1).filter(hasCharArt)
  const extras: CharacterPick[] = []
  if (main?.customImageDataUrl && main.codename) {
    const already = rest.some((c) => c.codename === main.codename)
    if (!already && rest.length < MAX_EXTRA_CHARACTERS) {
      extras.push({
        codename: main.codename,
        skin: main.skin,
      })
    }
  }
  extras.push(...rest)
  return extras.slice(0, MAX_EXTRA_CHARACTERS)
}
