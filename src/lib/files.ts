/** Photos and recordings as files, in a private folder only this app can open. The only file that talks to the file plugin. */
import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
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
