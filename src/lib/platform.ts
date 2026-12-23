/**
 * True in the mobile app (`npm run build:app`), false on the website.
 * Decided when building, so the website never even contains the app-only code.
 */
export const isApp = import.meta.env.MODE === 'app'
