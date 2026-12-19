import type { LayoutSlot, LayoutTheme } from '../types'

/** 方格 / 斗魂骨架：左冠军，右上 2–4，右下 5–8，铺满画面 */
export type MosaicThemeId = 'gild' | 'ember' | 'frost'

export function isMosaicTheme(theme?: LayoutTheme | string): theme is MosaicThemeId {
  return theme === 'gild' || theme === 'ember' || theme === 'frost'
}

export type MosaicBox = { x: number; y: number; w: number; h: number }

/** 名牌高度。冠军更高，用来压住视觉重心；其余只留一条，不吃掉立绘。 */
export function mosaicBarHeight(theme: MosaicThemeId, playerIndex: number): number {
  if (playerIndex === 0) return theme === 'gild' ? 78 : 70
  if (playerIndex <= 3) return 48
  return 40
}

export function mosaicArtBox(
  theme: MosaicThemeId,
  slot: Pick<LayoutSlot, 'x' | 'y' | 'w' | 'h' | 'playerIndex'>,
): MosaicBox {
  const bar = Math.min(mosaicBarHeight(theme, slot.playerIndex), slot.h - 36)
  return { x: slot.x, y: slot.y, w: slot.w, h: slot.h - bar }
}
