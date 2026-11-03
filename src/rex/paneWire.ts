// A pane's socket carries frames: one type byte, a big-endian u32 length, the payload.
export enum Frame {
  Hello = 1,
  Input = 2,
  Resize = 3,
  Output = 4,
  Exit = 5,
}

export interface PaneHello {
  id: string
  cols: number
  rows: number
  // The Rex block the pane runs in, so a split made from it lands beside it.
  block: string | null
}

export interface PaneSize {
  cols: number
  rows: number
}

const HEADER = 5

export function encodeFrame(
  type: Frame,
  payload: Uint8Array | string = new Uint8Array(0)
): Uint8Array {
  const body =
    typeof payload === 'string' ? new TextEncoder().encode(payload) : payload
  const out = new Uint8Array(HEADER + body.length)
  out[0] = type
  new DataView(out.buffer).setUint32(1, body.length)
  out.set(body, HEADER)
  return out
}

export function frameReader(
  onFrame: (type: Frame, payload: Uint8Array) => void
): (chunk: Uint8Array) => void {
  let pending: Uint8Array = new Uint8Array(0)
  return (chunk) => {
    pending = pending.length === 0 ? chunk : Buffer.concat([pending, chunk])
    while (pending.length >= HEADER) {
      const length = new DataView(pending.buffer, pending.byteOffset).getUint32(
        1
      )
      if (pending.length < HEADER + length) {
        return
      }
      const type = pending[0] as Frame
      const payload = pending.slice(HEADER, HEADER + length)
      pending = pending.slice(HEADER + length)
      onFrame(type, payload)
    }
  }
}

export const decodeJson = <T>(payload: Uint8Array): T =>
  JSON.parse(new TextDecoder().decode(payload)) as T
