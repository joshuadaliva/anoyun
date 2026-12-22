/**
 * Offline pattern parsing for quick phrases (Phase 1).
 * Gemini will take over messy phrasing in Phase 2.
 */

const WHERE_PATTERNS: RegExp[] = [
  // English: "I put my passport in the blue bag", "keys are in the drawer"
  /^(?:i\s+)?(?:put|left|placed|kept|stored|hid)\s+(?:my\s+|the\s+)?(.+?)\s+(?:in|on|at|inside|under|behind|beside|near)\s+(?:the\s+|my\s+)?(.+)$/i,
  /^(?:my\s+|the\s+)?(.+?)\s+(?:is|are)\s+(?:in|on|at|inside|under|behind|beside|near)\s+(?:the\s+|my\s+)?(.+)$/i,
  // Filipino: "Nilagay ko ang passport sa asul na bag", "susi nasa drawer"
  /^(?:nilagay|inilagay|tinago|itinago|iniwan)\s+ko\s+(?:ang\s+|yung\s+|'yung\s+)?(.+?)\s+(?:sa|nasa)\s+(.+)$/i,
  /^(?:ang\s+|yung\s+|'yung\s+)?(.+?)\s*[,:-]?\s+(?:ay\s+)?nasa\s+(.+)$/i,
  /^(.+?)\s*[,:-]\s*(?:sa\s+)?(.+)$/,
  /^(.+?)\s+sa\s+(.+)$/i,
]

export function parseWhere(input: string): { item: string; location: string } | null {
  const s = input.trim().replace(/[.!]+$/, '')
  for (const re of WHERE_PATTERNS) {
    const m = s.match(re)
    if (m && m[1].trim() && m[2].trim()) {
      return { item: cap(m[1].trim()), location: cap(m[2].trim()) }
    }
  }
  return null
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const AMT = String.raw`(?:₱|php|p)?\s*([\d,]+(?:\.\d+)?)\s*(?:pesos?|php)?`
const FOR = String.raw`(?:\s+(?:para sa|para|for|pang)\s+(.+))?`
const DEBT_PATTERNS: Array<[RegExp, 'owedToMe' | 'iOwe']> = [
  // "ako kay" / "ko kay" first: "Umutang ako kay Ana" also starts like "Umutang si Ana", which means the opposite
  [new RegExp(String.raw`^(?:(?:inutang|utang|hiniram) ko kay|(?:may utang|umutang|nangutang|humiram|nanghiram) ako kay)\s+(.+?)\s+(?:ang\s+|ng\s+|na\s+)?${AMT}${FOR}$`, 'i'), 'iOwe'],
  [new RegExp(String.raw`^(?:inutang|umutang|nangutang|hiniram|humiram)\s+(?:ni|si|sa akin si)?\s*(.+?)\s+(?:ang\s+|ng\s+)?${AMT}${FOR}$`, 'i'), 'owedToMe'],
  [new RegExp(String.raw`^(?:may utang\s+(?:sa akin\s+)?(?:si|ni)\s+)(.+?)\s+(?:na\s+|ng\s+)?${AMT}${FOR}$`, 'i'), 'owedToMe'],
  [new RegExp(String.raw`^(.+?)\s+(?:owes me|borrowed)\s+${AMT}${FOR}$`, 'i'), 'owedToMe'],
  [new RegExp(String.raw`^(?:i owe|i borrowed from)\s+(.+?)\s+${AMT}${FOR}$`, 'i'), 'iOwe'],
  [new RegExp(String.raw`^(?:i lent|pinautang ko si|pinahiram ko si)\s+(.+?)\s+(?:ng\s+)?${AMT}${FOR}$`, 'i'), 'owedToMe'],
]

/** "Inutang ni Mark ang 500 para sa lunch" → Mark owes me ₱500 for lunch */
export function parseDebt(input: string): { person: string; direction: 'owedToMe' | 'iOwe'; amount: number; purpose?: string } | null {
  // "Umutang si Mark sa akin ng 500": "sa akin" only says it's me, it isn't part of the name ("para sa akin" is a purpose)
  const s = input.trim().replace(/[.!]+$/, '').replace(/(para)?\s+sa akin\b/gi, (all, para) => (para ? all : ''))
  for (const [re, direction] of DEBT_PATTERNS) {
    const m = s.match(re)
    // "Umutang ako ng 500": who it was from is missing, and "ako" is not a person
    if (!m || /^(?:ako|ko|i)(?:\s+kay\b|$)/i.test(m[1])) continue
    const amount = parseFloat(m[2].replace(/,/g, ''))
    if (!(amount > 0)) continue
    return { person: cap(m[1].trim()), direction, amount, purpose: m[3]?.trim() }
  }
  return null
}
