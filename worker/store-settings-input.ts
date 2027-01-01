import { decode, encode, hasPngSignature } from 'fast-png'
import { ApiError } from './platform.ts'

export function text(value: unknown, limit: number, label: string, multiline = false) {
  if (typeof value !== 'string' || value.length > limit * 2 || Array.from(value.trim()).length > limit ||
      Array.from(value).some(character => { const code = character.charCodeAt(0); return code === 127 || (code < 32 && !(multiline && [9, 10, 13].includes(code))) })) throw new ApiError(`${label}无效，最多 ${limit} 个字。`)
  return value.trim()
}

export function version(value: unknown) {
  if (!Number.isSafeInteger(value) || Number(value) < 0) throw new ApiError('设置版本无效，请刷新后重试。')
  return Number(value)
}

// Only bounded PNG pixels survive. Never retain uploaded metadata or trailing bytes.
export function cleanStoreLogo(value: unknown): string {
  if (typeof value !== 'string' || value.length > 350000 || !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) throw new ApiError('请通过上传按钮选择有效的 PNG / JPG Logo。')
  try {
    const raw = Uint8Array.from(atob(value.slice(value.indexOf(',') + 1)), char => char.charCodeAt(0))
    if (raw.length > 256 * 1024 || raw.length < 33 || !hasPngSignature(raw)) throw new Error()
    const view = new DataView(raw.buffer)
    const width = view.getUint32(16), height = view.getUint32(20)
    if (view.getUint32(8) !== 13 || new TextDecoder().decode(raw.slice(12, 16)) !== 'IHDR' || !width || !height || width > 256 || height > 256) throw new Error()
    const image = decode(raw, { checkCrc: true })
    const safe = encode({ width: image.width, height: image.height, data: image.data, channels: image.channels, depth: image.depth, palette: image.palette, transparency: image.transparency })
    if (safe.length > 256 * 1024) throw new Error()
    return 'data:image/png;base64,' + btoa(Array.from(safe, byte => String.fromCharCode(byte)).join(''))
  } catch { throw new ApiError('Logo 图片无效或过大，请重新上传。') }
}

export function brandingInput(data: Record<string, unknown>, multilineDescription = false) {
  return {
    version: version(data.version),
    name: text(data.name, 32, '店铺名称'),
    pageTitle: text(data.pageTitle, 80, '网页标题'),
    description: text(data.description, 200, '首页简介', multilineDescription),
    logo: data.logo === '' ? '' : cleanStoreLogo(data.logo),
  }
}
