/**
 * Backups come back in phase 2C of docs/mobile-app-plan.md. They have to be rebuilt for SQLite and for saving files on a
 * phone; the version that made the website's backup files is in git, on `main`.
 */
export const BACKUP_READY: boolean = false
export const NO_BACKUP_YET = 'Backups don’t work in the app yet. Don’t keep real notes here for now.'

export async function exportBackup() {
  throw new Error(NO_BACKUP_YET)
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function importBackup(_file: File) {
  throw new Error(NO_BACKUP_YET)
}
