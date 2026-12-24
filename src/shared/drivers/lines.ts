import type { StreamEvent, StreamSplitter } from './driver'

const LINE_END_RE = /[\r\n]+/

/** Past this without a line end it isn't a ground station's; their own lines are about 100 characters. */
const MAX_LINE = 512

/** Splits the stream of a ground station that sends one message a line. `readLine` is given each, trimmed and never empty. */
export class LineSplitter implements StreamSplitter {
  private buf = ''

  constructor(private readonly readLine: (raw: string) => StreamEvent) {}

  push(chunk: string): StreamEvent[] {
    const lines = (this.buf + chunk).split(LINE_END_RE)
    this.buf = lines.pop()!
    if (this.buf.length > MAX_LINE) {
      lines.push(this.buf)
      this.buf = ''
    }
    return lines.flatMap(line => this.read(line))
  }

  flush(): StreamEvent[] {
    if (this.read(this.buf)[0]?.kind !== 'packet') return [] // the rest of it may still come
    return this.close()
  }

  close(): StreamEvent[] {
    const events = this.read(this.buf)
    this.buf = ''
    return events
  }

  private read(line: string): StreamEvent[] {
    const raw = line.trim()
    return raw ? [this.readLine(raw)] : []
  }
}
