/** The Back button, reading long answers aloud, and what Dictate says when it ends */
import './resolve.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const { AGAIN, backTo, closeTop, onBack, pressBack } = await import('../src/lib/back.ts')
const { inParts } = await import('../src/lib/speakParts.ts')

test('Back closes only what is on top, one at a time', () => {
  const closed: string[] = []
  const add = (name: string) => { const gone = onBack(() => { closed.push(name); gone() }); return gone }
  add('sheet'); add('photo'); add('question')
  assert.equal(closeTop(), true)
  assert.deepEqual(closed, ['question'])
  closeTop(); closeTop()
  assert.deepEqual(closed, ['question', 'photo', 'sheet'])
  assert.equal(closeTop(), false) // nothing open: Back goes to the page before
})

test('Something closed another way no longer takes a Back', () => {
  const closed: string[] = []
  const under = onBack(() => closed.push('under')), middle = onBack(() => closed.push('middle')), top = onBack(() => closed.push('top'))
  middle(); middle()
  closeTop()
  top()
  closeTop()
  under()
  assert.deepEqual(closed, ['top', 'under'])
  assert.equal(closeTop(), false)
})

test('Something that stays open on purpose keeps taking Back', () => {
  let asked = 0
  const done = onBack(() => { asked++ }) // like "Still recording"
  assert.equal(closeTop() && closeTop(), true)
  assert.equal(asked, 2)
  done()
})

test('Back with nothing open', () => {
  assert.equal(backTo('/', 0), 'leave')
  assert.equal(backTo('/', 7), 'leave')
  assert.equal(backTo('/timeline', 3), 'leave')
  assert.equal(backTo('/people/', 3), 'leave')
  assert.equal(backTo('/people/ana', 3), 'back')
  assert.equal(backTo('/memory/1', 2), 'back')
  assert.equal(backTo('/tasks', 0), 'home') // opened by a reminder
})

test('Leaving the app takes two quick presses on a main page', () => {
  const did: string[] = []
  const press = (path: string, at: number) => pressBack(path, 3, { back: () => did.push('back'), home: () => did.push('home'), ask: () => did.push('ask'), leave: () => did.push('leave') }, at)
  const now = () => did.splice(0).join(' ')
  press('/timeline', 10); assert.equal(now(), 'ask')
  press('/timeline', 900); assert.equal(now(), 'leave')
  press('/', 1000); assert.equal(now(), 'ask') // opened again right away: asks again
  press('/', 1000 + AGAIN); assert.equal(now(), 'ask') // too slow
  // Something closed or a page left in between doesn't count as the first press
  const gone = onBack(() => { did.push('sheet'); gone() })
  press('/', 3100); press('/', 3200); assert.equal(now(), 'sheet ask')
  press('/tasks', 3300); press('/', 3400); assert.equal(now(), 'back ask')
  press('/people', 3500); assert.equal(now(), 'leave')
})

test('Long answers are read in parts, with every word in order', () => {
  assert.deepEqual(inParts('Nasa drawer.'), ['Nasa drawer.'])
  assert.deepEqual(inParts('  '), [])
  const words = (s: string) => s.split(/\s+/).filter(Boolean)
  const long = Array.from({ length: 900 }, (_, i) => `Word${i} is here${i % 7 ? '' : '.'}`).join(' ')
  const parts = inParts(long)
  assert.ok(parts.length > 2 && parts.every((p) => p.length <= 3500))
  assert.deepEqual(words(parts.join(' ')), words(long))
  assert.ok(parts.slice(0, -1).every((p) => p.endsWith('.')))
  const solid = 'a'.repeat(9000)
  assert.equal(inParts(solid).join(''), solid)
  assert.ok(inParts('b'.repeat(2000) + ' ' + 'c'.repeat(3000)).every((p) => /^(b+|c+)$/.test(p)))
})
