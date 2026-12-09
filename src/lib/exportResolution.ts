/** 导出分辨率。按海报高度对齐，画面内容不变，只放大像素。 */
export type ExportResolutionId = '1080p' | '2k' | '4k'

export const EXPORT_RESOLUTIONS: ReadonlyArray<{
  id: ExportResolutionId
  label: string
  height: number
}> = [
  { id: '1080p', label: '1080P', height: 1080 },
  { id: '2k', label: '2K', height: 1440 },
  { id: '4k', label: '4K', height: 2160 },
]

const STORAGE_KEY = 'top8-export-resolution'

export function loadExportResolution(): ExportResolutionId {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw === '1080p' || raw === '2k' || raw === '4k') return raw
  } catch {
    /* private mode */
  }
  return '1080p'
}

export function saveExportResolution(id: ExportResolutionId): void {
  try {
    localStorage.setItem(STORAGE_KEY, id)
  } catch {
    /* ignore quota */
  }
}

export function exportPixelSize(
  layoutWidth: number,
  layoutHeight: number,
  id: ExportResolutionId,
): { width: number; height: number; scale: number; label: string } {
  const preset = EXPORT_RESOLUTIONS.find((item) => item.id === id) ?? EXPORT_RESOLUTIONS[0]
  const baseHeight = layoutHeight > 0 ? layoutHeight : preset.height
  const scale = preset.height / baseHeight
  return {
    scale,
    width: Math.max(1, Math.round(layoutWidth * scale)),
    height: Math.max(1, Math.round(baseHeight * scale)),
    label: preset.label,
  }
}
