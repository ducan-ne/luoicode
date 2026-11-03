import { randomBytes } from 'node:crypto'

// Bun's WebSocket client ignores a `unix` option and dials TCP, so the framing is done here.
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'

enum Op {
  Continuation = 0,
  Text = 1,
  Close = 8,
  Ping = 9,
  Pong = 10,
}

export interface UnixWebSocket {
  send: (text: string) => void
  close: () => void
}

interface Handlers {
  onMessage: (text: string) => void
  onClose: () => void
}

const acceptFor = (key: string) =>
  new Bun.CryptoHasher('sha1').update(`${key}${GUID}`).digest('base64')

// Client frames are always masked (RFC 6455 §5.3).
function frame(op: Op, payload: Uint8Array): Uint8Array {
  const { length } = payload
  const extra = length < 126 ? 0 : length < 65_536 ? 2 : 8
  const out = new Uint8Array(2 + extra + 4 + length)
  out[0] = 0x80 + op
  if (extra === 0) {
    out[1] = 0x80 + length
  } else if (extra === 2) {
    out[1] = 0x80 + 126
    new DataView(out.buffer).setUint16(2, length)
  } else {
    out[1] = 0x80 + 127
    new DataView(out.buffer).setBigUint64(2, BigInt(length))
  }
  const mask = randomBytes(4)
  out.set(mask, 2 + extra)
  const body = 2 + extra + 4
  for (let at = 0; at < length; at += 1) {
    // oxlint-disable-next-line no-bitwise -- the masking RFC 6455 §5.3 asks of a client is an XOR
    out[body + at] = payload[at]! ^ mask[at % 4]!
  }
  return out
}

export function connectUnixWebSocket(
  socketPath: string,
  path: string,
  protocol: string,
  handlers: Handlers
): Promise<UnixWebSocket> {
  const key = randomBytes(16).toString('base64')
  const encoder = new TextEncoder()
  const decoder = new TextDecoder()
  let pending = new Uint8Array(0)
  let upgraded = false
  let fragments: Uint8Array[] = []
  let closed = false

  const { promise, reject, resolve } = Promise.withResolvers<UnixWebSocket>()
  {
    const finish = () => {
      if (!closed) {
        closed = true
        handlers.onClose()
      }
    }

    const readFrames = (socket: { write: (data: Uint8Array) => number }) => {
      for (;;) {
        if (pending.length < 2) {
          return
        }
        // Server frames are unmasked: the length byte is all length.
        const fin = pending[0]! >= 0x80
        const op = pending[0]! % 0x10
        let length = pending[1]! % 0x80
        let at = 2
        if (length === 126) {
          if (pending.length < 4) {
            return
          }
          length = new DataView(pending.buffer, pending.byteOffset).getUint16(2)
          at = 4
        } else if (length === 127) {
          if (pending.length < 10) {
            return
          }
          length = Number(
            new DataView(pending.buffer, pending.byteOffset).getBigUint64(2)
          )
          at = 10
        }
        if (pending.length < at + length) {
          return
        }
        const payload = pending.slice(at, at + length)
        pending = pending.slice(at + length)
        if (op === Op.Ping) {
          socket.write(frame(Op.Pong, payload))
        } else if (op === Op.Close) {
          finish()
          return
        } else if (op === Op.Text || op === Op.Continuation) {
          fragments.push(payload)
          if (fin) {
            const whole = Buffer.concat(fragments)
            fragments = []
            handlers.onMessage(decoder.decode(whole))
          }
        }
      }
    }

    const dial = async () => {
      try {
        await Bun.connect({
          socket: {
            close: finish,
            data(socket, chunk) {
              pending = Buffer.concat([pending, chunk])
              if (!upgraded) {
                const end = Buffer.from(pending).indexOf('\r\n\r\n')
                if (end === -1) {
                  return
                }
                const head = decoder.decode(pending.slice(0, end))
                pending = pending.slice(end + 4)
                const accept = /sec-websocket-accept:\s*(\S+)/iu.exec(head)?.[1]
                if (
                  !head.startsWith('HTTP/1.1 101') ||
                  accept !== acceptFor(key)
                ) {
                  socket.end()
                  reject(new Error(head.split('\r\n')[0] ?? 'upgrade refused'))
                  return
                }
                upgraded = true
                resolve({
                  close: () => {
                    if (!closed) {
                      socket.write(
                        frame(Op.Close, new Uint8Array([0x03, 0xe8]))
                      )
                      socket.end()
                      finish()
                    }
                  },
                  send: (text) => {
                    socket.write(frame(Op.Text, encoder.encode(text)))
                  },
                })
              }
              readFrames(socket)
            },
            error(_socket, error) {
              reject(error)
              finish()
            },
            open(socket) {
              socket.write(
                encoder.encode(
                  [
                    `GET ${path} HTTP/1.1`,
                    'Host: localhost',
                    'Upgrade: websocket',
                    'Connection: Upgrade',
                    `Sec-WebSocket-Key: ${key}`,
                    'Sec-WebSocket-Version: 13',
                    `Sec-WebSocket-Protocol: ${protocol}`,
                    '',
                    '',
                  ].join('\r\n')
                )
              )
            },
          },
          unix: socketPath,
        })
      } catch (error) {
        reject(error)
      }
    }
    void dial()
  }
  return promise
}
