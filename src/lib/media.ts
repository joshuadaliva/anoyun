/**
 * Photos and recordings. A new one is a Blob (from the camera or the microphone). Saving a row that has one turns it into
 * a StoredFile: the file itself is in the app's private folder, and the database keeps only its name, type and size.
 * Both can be shown, played and sent to the AI the same way.
 */
export type Media = Blob | StoredFile

/** Where the files are kept (lib/files.ts on the phone) */
export interface FileStore {
  open(): Promise<void>
  /** Counts as done only when the whole file is written */
  write(name: string, content: Blob): Promise<void>
  read(name: string): Promise<ArrayBuffer>
  /** For <img> and <audio> */
  url(name: string): string
  list(): Promise<string[]>
  remove(name: string): Promise<void>
  /** Delete all of them */
  wipe(): Promise<void>
}

export class StoredFile {
  readonly name: string
  readonly type: string
  readonly size: number
  /** What's in it, until it's written to its file */
  fresh: Blob | undefined
  private readonly store: FileStore
  private writing: Promise<void> | null = null

  constructor(store: FileStore, name: string, type: string, size: number, fresh?: Blob) {
    this.store = store
    this.name = name
    this.type = type
    this.size = size
    this.fresh = fresh
  }

  get url() { return this.store.url(this.name) }
  arrayBuffer(): Promise<ArrayBuffer> { return this.fresh ? this.fresh.arrayBuffer() : this.store.read(this.name) }

  /** Writes the file, once. After a failure the next call tries again. */
  save(): Promise<void> {
    const content = this.fresh
    if (!content) return Promise.resolve()
    return (this.writing ??= this.store.write(this.name, content)
      .then(() => { this.fresh = undefined })
      .finally(() => { this.writing = null }))
  }
}

export async function toBlob(m: Media): Promise<Blob> {
  return m instanceof Blob ? m : m.fresh ?? new Blob([await m.arrayBuffer()], { type: m.type })
}

/** An address for <img> or <audio>. Call `close` when it's no longer shown. */
export function openUrl(m: Media): { url: string; close: () => void } {
  const content = m instanceof Blob ? m : m.fresh
  if (!content) return { url: (m as StoredFile).url, close: () => {} }
  const url = URL.createObjectURL(content)
  return { url, close: () => URL.revokeObjectURL(url) }
}

const ENDINGS: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/heic': 'heic', 'image/heif': 'heif', 'image/avif': 'avif',
  'audio/webm': 'webm', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/wav': 'wav',
}
/** The ending tells the phone what kind of file it is */
export const fileNameFor = (id: string, type: string) => `${id}.${ENDINGS[type.split(';')[0].toLowerCase()] ?? 'bin'}`
