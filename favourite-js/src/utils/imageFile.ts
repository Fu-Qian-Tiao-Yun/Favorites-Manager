// 图片文件相关的辅助函数：判断图片并读取为压缩后的 base64，
// 用于自动把图片本身当作封面。压缩是为了避免 localStorage 超出配额（约 5MB）。

export const IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|bmp|svg|avif|ico)(\?.*)?$/i

export const isImageFile = (file?: File | null): boolean =>
  !!file && (file.type.startsWith('image/') || IMAGE_EXT_RE.test(file.name))

export const isImagePath = (value?: string | null): boolean =>
  !!value && (value.startsWith('data:image/') || IMAGE_EXT_RE.test(value))

export const fileToDataUrl = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = (err) => reject(err)
    reader.readAsDataURL(file)
  })

/** 把图片压缩成小尺寸的 base64，避免封面占满本地存储配额 */
export async function compressImageFile(file: File, maxSize = 512, quality = 0.72): Promise<string> {
  const original = await fileToDataUrl(file)
  return compressDataUrl(original, maxSize, quality)
}

export async function compressDataUrl(dataUrl: string, maxSize = 512, quality = 0.72): Promise<string> {
  if (!dataUrl.startsWith('data:image/')) return dataUrl
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      try {
        const { width, height } = img
        if (!width || !height) {
          resolve(dataUrl)
          return
        }
        const scale = Math.min(1, maxSize / Math.max(width, height))
        const w = Math.max(1, Math.round(width * scale))
        const h = Math.max(1, Math.round(height * scale))
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          resolve(dataUrl)
          return
        }
        // 用白色底图避免透明 PNG 转 JPEG 后变黑
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, w, h)
        ctx.drawImage(img, 0, 0, w, h)
        let compressed = canvas.toDataURL('image/webp', quality)
        if (!compressed.startsWith('data:image/webp')) {
          compressed = canvas.toDataURL('image/jpeg', quality)
        }
        // 压缩后反而更大（如很小的图或 SVG）则保留原图
        resolve(compressed.length < dataUrl.length ? compressed : dataUrl)
      } catch {
        resolve(dataUrl)
      }
    }
    img.onerror = () => resolve(dataUrl)
    img.src = dataUrl
  })
}
