import { encodeFrame, Frame, frameReader } from './paneWire'

// The view's own teardown may not arrive before the socket closes.
const RESTORE =
  '\u001B[?1000l\u001B[?1002l\u001B[?1003l\u001B[?1006l\u001B[<u\u001B[?25h\u001B[0m\u001B[?1049l'

// The process a Rex split runs: a raw tty relayed to the luoicode that owns the view.
export async function runPaneClient(socket: string, id: string) {
  const { stdin, stdout } = process
  const size = () => ({ cols: stdout.columns || 80, rows: stdout.rows || 24 })
  const done = Promise.withResolvers<number>()
  const finish = (code: number) => {
    if (stdin.isTTY) {
      stdin.setRawMode(false)
    }
    stdout.write(RESTORE)
    done.resolve(code)
  }

  const read = frameReader((type, payload) => {
    if (type === Frame.Output) {
      stdout.write(payload)
    } else if (type === Frame.Exit) {
      finish(0)
    }
  })

  try {
    const conn = await Bun.connect({
      socket: {
        close: () => finish(0),
        data: (_socket, chunk) => read(chunk),
        error: () => finish(1),
      },
      unix: socket,
    })
    conn.write(
      encodeFrame(
        Frame.Hello,
        JSON.stringify({ block: process.env.REX_BLOCK ?? null, id, ...size() })
      )
    )
    if (stdin.isTTY) {
      stdin.setRawMode(true)
    }
    stdin.on('data', (chunk: Buffer) => {
      conn.write(encodeFrame(Frame.Input, chunk))
    })
    process.on('SIGWINCH', () => {
      conn.write(encodeFrame(Frame.Resize, JSON.stringify(size())))
    })
    process.on('SIGHUP', () => conn.end())
  } catch {
    process.stderr.write(`luoicode pane: cannot reach ${socket}\n`)
    return 1
  }
  return done.promise
}
