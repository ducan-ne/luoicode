// OpenTUI's EditBuffer.getText reads at most this many bytes back.
const EDITOR_TEXT_BYTES = 1024 * 1024
const LONG_LINE_CHARS = 10_000

export const isReadOnlyText = (text: string): boolean =>
  text.length > EDITOR_TEXT_BYTES / 4 &&
  Buffer.byteLength(text) > EDITOR_TEXT_BYTES

// Past either limit the text opens plain: no grammar, no language server, no symbols.
export function isLargeText(text: string): boolean {
  if (isReadOnlyText(text)) {
    return true
  }
  let start = 0
  while (start < text.length) {
    const end = text.indexOf('\n', start)
    const stop = end === -1 ? text.length : end
    if (stop - start > LONG_LINE_CHARS) {
      return true
    }
    start = stop + 1
  }
  return false
}
