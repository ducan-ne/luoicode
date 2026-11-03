import { extname } from 'node:path'

import { initWasm, Resvg } from '@resvg/resvg-wasm'
import resvgWasm from '@resvg/resvg-wasm/index_bg.wasm' with { type: 'file' }

// Pixels to spare for the terminal to scale down, without rasterising a poster.
const MAX_SIDE = 2048
const MIN_SIDE = 512

let ready: Promise<void> | null = null

export const isSvgPath = (path: string) =>
  extname(path).toLowerCase() === '.svg'

// The text's own pixel size can be a 16px icon: scale up into a range kitty draws crisply.
export async function rasterizeSvg(source: string): Promise<Uint8Array> {
  ready ??= initWasm(Bun.file(resvgWasm).arrayBuffer())
  await ready
  const probe = new Resvg(source)
  const side = Math.max(probe.width, probe.height, 1)
  probe.free()
  const zoom = Math.min(MAX_SIDE / side, Math.max(1, MIN_SIDE / side))
  const svg = new Resvg(source, { fitTo: { mode: 'zoom', value: zoom } })
  const image = svg.render()
  const png = image.asPng()
  image.free()
  svg.free()
  return png
}
