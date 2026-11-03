import { extname } from 'node:path'

const IMAGE_EXTS = new Set(['.gif', '.jpeg', '.jpg', '.png', '.webp'])

export function isImagePath(path: string): boolean {
  return IMAGE_EXTS.has(extname(path).toLowerCase())
}
