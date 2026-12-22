/** The money side of Debts & loans: what's left, the totals, and payments. The page only shows it. */
import { db } from '../db'
import type { Debt, DebtDirection, Payment } from '../types'
import { cleanDate, uid } from './format'

/** To the centavo: 1000 - 333.33 - 333.33 - 333.34 is not exactly 0 in a computer */
const centavos = (n: number) => Math.round(n * 100) / 100

export type DebtWithLeft = Debt & { paid: number; left: number }

/** Each debt with what's been paid and what's left (borrowed items have no money left) */
export function withBalances(debts: Debt[], payments: Payment[]): DebtWithLeft[] {
  const paid: Record<string, number> = {}
  for (const p of payments) paid[p.debtId] = (paid[p.debtId] ?? 0) + p.amount
  return debts.map((d) => ({ ...d, dueDate: cleanDate(d.dueDate), paid: centavos(paid[d.id] ?? 0), left: d.kind === 'money' ? Math.max(0, centavos((d.amount ?? 0) - (paid[d.id] ?? 0))) : 0 }))
}

/** Total still open in one direction */
export const totalOpen = (list: DebtWithLeft[], dir: DebtDirection) =>
  list.filter((d) => !d.settled && d.direction === dir).reduce((a, d) => a + d.left, 0)

/** Record a payment. Paying everything that's left settles the debt. */
export async function payDebt(debt: Pick<DebtWithLeft, 'id' | 'left'>, amount: number) {
  await db.payments.add({ id: uid(), debtId: debt.id, amount, at: Date.now() })
  const full = amount >= debt.left
  if (full) await db.debts.update(debt.id, { settled: true, settledAt: Date.now() })
  return { full, left: centavos(debt.left - amount) }
}
