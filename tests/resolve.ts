/** The app's files import each other without ".ts", which Node needs. Import this first, then the app's files with await import(). */
import { registerHooks } from 'node:module'

registerHooks({ resolve: (s, c, next) => { try { return next(s, c) } catch (e) { if (s.startsWith('.')) return next(`${s}.ts`, c); throw e } } })
