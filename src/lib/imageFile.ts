/** 读取并压缩图片为 data URL，避免撑爆 localStorage。带透明通道时保留 PNG。 */

export type ReadImageResult = {
  dataUrl: string
  mime: string
}

function canvasHasTransparency(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
): boolean {
  try {
    const { data } = ctx.getImageData(0, 0, w, h)
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] < 254) return true
    }
  } catch {
    return false
  }
  return false
}

export function mimeFromDataUrl(dataUrl: string): string | undefined {
  const match = /^data:([^;,]+)/.exec(dataUrl)
  return match?.[1]
}

export function readImageFile(
  file: File,
  opts: { maxEdge?: number; quality?: number; mime?: string } = {},
): Promise<ReadImageResult> {
  const maxEdge = opts.maxEdge ?? 1920
  const quality = opts.quality ?? 0.86
  const requestedMime = opts.mime

  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('读取图片失败'))
    reader.onload = () => {
      const src = String(reader.result ?? '')
      const img = new Image()
      img.onload = () => {
        const scale = Math.min(1, maxEdge / Math.max(img.width, img.height))
        const w = Math.max(1, Math.round(img.width * scale))
        const h = Math.max(1, Math.round(img.height * scale))
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d', { alpha: true })
        if (!ctx) {
          reject(new Error('无法处理图片'))
          return
        }
        ctx.clearRect(0, 0, w, h)
        ctx.drawImage(img, 0, 0, w, h)
        const keepAlpha = canvasHasTransparency(ctx, w, h)
        let mime = requestedMime ?? 'image/jpeg'
        if (keepAlpha && mime !== 'image/png' && mime !== 'image/webp') {
          mime = 'image/png'
        }
        try {
          const dataUrl =
            mime === 'image/jpeg' || mime === 'image/webp'
              ? canvas.toDataURL(mime, quality)
              : canvas.toDataURL(mime)
          resolve({ dataUrl, mime: mimeFromDataUrl(dataUrl) ?? mime })
        } catch {
          resolve({ dataUrl: src, mime: mimeFromDataUrl(src) ?? file.type ?? 'image/png' })
        }
      }
      img.onerror = () => reject(new Error('图片解码失败'))
      img.src = src
    }
    reader.readAsDataURL(file)
  })
}
