import { countOld, openOld } from './old-db.js'
import { makeBackup } from './backup.js'

const $ = (id) => document.getElementById(id)
const state = $('state'), save = $('save'), progress = $('progress'), result = $('result')
const say = (el, text) => { el.textContent = text; el.hidden = false }

let db = null
try {
  db = await openOld()
  const found = db ? await countOld(db) : []
  if (!found.length) state.textContent = 'There are no notes from the old website in this browser. If you used another browser or device, open this page there.'
  else {
    state.textContent = `Found in this browser: ${found.join(', ')}.`
    save.hidden = false
  }
} catch (e) {
  console.error(e)
  state.textContent = `Your browser could not open the old notes (${e?.message ?? e}). They were not changed. Close other AnoYun tabs, then reload this page.`
}

save.addEventListener('click', async () => {
  save.disabled = true
  result.hidden = true
  progress.hidden = false
  try {
    const { file, missing } = await makeBackup(db, (part) => { progress.value = part })
    const now = new Date()
    const two = (n) => String(n).padStart(2, '0')
    const name = `anoyun-backup-${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}-${two(now.getHours())}-${two(now.getMinutes())}.json`
    const a = document.createElement('a')
    a.href = URL.createObjectURL(file)
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 60000)
    say(result, `Your browser is saving ${name}. Look for it in your Downloads.${missing ? ` ${missing} ${missing === 1 ? 'photo or recording' : 'photos or recordings'} could not be read and ${missing === 1 ? 'is' : 'are'} not in it.` : ''}`)
  } catch (e) {
    console.error(e)
    say(result, `The file could not be made (${e?.message ?? e}). Your notes were not changed. Free up some space, then try again.`)
  }
  progress.hidden = true
  save.disabled = false
})
