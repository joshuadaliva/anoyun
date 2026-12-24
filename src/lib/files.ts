/** Photos and recordings as files, in a private folder only this app can open. The only file that talks to the file plugin. */
import { Capacitor } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import type { FileStore } from './media'

const FOLDER = 'media'
const at = (name: string) => ({ path: `${FOLDER}/${name}`, directory: Directory.Data })
/** Written in parts, so a long recording never has to cross to Android in one piece */
const PART = 1024 * 1024

const base64 = (part: Blob) => new Promise<string>((ok, no) => {
  const r = new FileReader()
  r.onload = () => { const s = r.result as string; ok(s.slice(s.indexOf(',') + 1)) }
  r.onerror = () => no(r.error)
  r.readAsDataURL(part)
})

let base = ''

export const phoneFiles: FileStore = {
  async open() {
    await Filesystem.mkdir({ path: FOLDER, directory: Directory.Data, recursive: true }).catch(() => {}) // already there
    base = Capacitor.convertFileSrc((await Filesystem.getUri({ path: FOLDER, directory: Directory.Data })).uri).replace(/\/+$/, '')
  },
  async write(name, content) {
    await Filesystem.writeFile({ ...at(name), data: await base64(content.slice(0, PART)) })
    for (let from = PART; from < content.size; from += PART) {
      await Filesystem.appendFile({ ...at(name), data: await base64(content.slice(from, from + PART)) })
    }
    const { size } = await Filesystem.stat(at(name))
    if (size !== content.size) throw new Error('A photo or recording could not be written. Is the phone full?')
  },
  async read(name) {
    const r = await fetch(this.url(name))
    if (!r.ok) throw new Error('This photo or recording is missing from the phone.')
    return r.arrayBuffer()
  },
  url: (name) => `${base}/${name}`,
  list: async () => (await Filesystem.readdir({ path: FOLDER, directory: Directory.Data })).files.filter((f) => f.type === 'file').map((f) => f.name),
  remove: (name) => Filesystem.deleteFile(at(name)),
  wipe: () => Filesystem.rmdir({ path: FOLDER, directory: Directory.Data, recursive: true }),
}

/** Notes from the home screen widget, waiting to be added (widgetNotes.ts). VoiceService.java and NoteBox.java write them. */
const waiting = (name: string) => ({ path: `widget/${name}`, directory: Directory.Data })
export const widgetFiles = {
  /** None yet: there is no folder */
  list: async () => (await Filesystem.readdir(waiting('')).catch(() => ({ files: [] }))).files.map((f) => f.name),
  async read(name: string, type: string) {
    const r = await fetch(Capacitor.convertFileSrc((await Filesystem.getUri(waiting(name))).uri))
    const content = new Blob([r.ok ? await r.arrayBuffer() : ''], { type })
    if (!content.size || content.size !== (await Filesystem.stat(waiting(name))).size) throw new Error('The note could not be read.')
    return content
  },
  remove: (name: string) => Filesystem.deleteFile(waiting(name)),
}

/** A copy other apps may read, for the Share screen. Only the last one is kept. */
export async function copyToShare(name: string, content: Blob): Promise<string> {
  await clearShared()
  const { uri } = await Filesystem.writeFile({ path: `share/${name}`, directory: Directory.Cache, data: await base64(content), recursive: true })
  return uri
}
const clearShared = () => Filesystem.rmdir({ path: 'share', directory: Directory.Cache, recursive: true }).catch(() => {}) // none yet

/** Copies that outlive their note: the last shared photo, and the camera's own file for each photo taken in the app */
export async function clearLeftovers() {
  await clearShared()
  const camera = { path: 'Pictures', directory: Directory.External }
  const { files } = await Filesystem.readdir(camera).catch(() => ({ files: [] }))
  for (const f of files) {
    // Not today's: one may belong to a note you're still writing
    if (f.type === 'file' && /^JPEG_.*\.jpg$/.test(f.name) && Date.now() - f.mtime > 24 * 3600_000) await Filesystem.deleteFile({ path: `Pictures/${f.name}`, directory: camera.directory })
  }
}

/** The phone's Documents folder, for backups. Files there stay when the app is uninstalled. */
let documents = ''
async function documentsFolder() {
  if (!documents) {
    // AnoYun Dev is a separate app with its own notes: its backups must not mix with the real ones
    const { uri } = await Filesystem.getUri({ path: '', directory: Directory.Data })
    documents = uri.includes('com.anoyun.app.dev') ? 'AnoYun Dev' : 'AnoYun'
  }
  return documents
}
const inDocuments = async (name: string) => ({ path: `${await documentsFolder()}/${name}`, directory: Directory.Documents })

export const documentFiles = {
  folder: documentsFolder,
  /** Adds text to a file, or starts it */
  async write(name: string, text: string, start: boolean) {
    const file = { ...(await inDocuments(name)), data: text, encoding: Encoding.UTF8 }
    if (start) await Filesystem.writeFile({ ...file, recursive: true })
    else await Filesystem.appendFile(file)
  },
  size: async (name: string) => (await Filesystem.stat(await inDocuments(name))).size,
  async rename(from: string, to: string) {
    const [a, b] = [await inDocuments(from), await inDocuments(to)]
    await Filesystem.rename({ from: a.path, to: b.path, directory: a.directory, toDirectory: b.directory })
  },
  /** Only the files this install made: Android hides the others */
  async list() {
    const { files } = await Filesystem.readdir(await inDocuments('')).catch(() => ({ files: [] }))
    return files.filter((f) => f.type === 'file').map((f) => ({ name: f.name, size: f.size }))
  },
  remove: async (name: string) => Filesystem.deleteFile(await inDocuments(name)),
  /** For the Share screen */
  uri: async (name: string) => (await Filesystem.getUri(await inDocuments(name))).uri,
}
export type DocumentFiles = typeof documentFiles
