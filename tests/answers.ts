/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * What Dexie, the database this app used before SQLite, answered to the same commands. Recorded from the real one on
 * 2026-12-23, just before it was removed. A short answer is kept as it is, a long one as a fingerprint.
 *
 * Changed what a test in localDb.test.ts asks? Then its recorded answer no longer fits. Write that new check with the
 * answer you expect, instead of making this file agree with whatever the app says now.
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

/** The same text for the same content, whatever the order of the fields. An undefined field counts as not there. */
export function print(v: any): string {
  const sorted = (x: any): any => (Array.isArray(x) ? x.map(sorted) : x !== null && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sorted(x[k])])) : x)
  const text = v === undefined ? 'undefined' : JSON.stringify(sorted(JSON.parse(JSON.stringify(v))))
  return text.length <= 60 ? text : `${Array.isArray(v) ? `${v.length} rows ` : ''}#${createHash('sha256').update(text).digest('base64url').slice(0, 16)}`
}

const file = new URL('./dexie-answers.json', import.meta.url)
let answers: Record<string, Record<string, string>> | undefined

export function sameAsDexie(test: string, what: string, answer: unknown) {
  answers ??= JSON.parse(readFileSync(file, 'utf8'))
  const want = answers![test]?.[what]
  assert.ok(want !== undefined, `Dexie's answer to "${test}: ${what}" was not recorded`)
  assert.equal(print(answer), want, `${what}. The app's answer: ${JSON.stringify(answer)?.slice(0, 600)}`)
}
