/** Android's Share screen: Messenger, Google Drive, another phone, or the phone's own gallery */
import { Capacitor } from '@capacitor/core'
import { Share } from '@capacitor/share'
import { copyToShare } from './files'

/** False in a browser on the computer: files are downloaded there */
export const canShareFiles = Capacitor.isNativePlatform()

/** False when it was closed without sending */
export async function shareUri(uri: string, title: string, dialogTitle?: string): Promise<boolean> {
  try {
    await Share.share({ title, files: [uri], dialogTitle })
    return true
  } catch (e) {
    if (/cancel/i.test(e instanceof Error ? e.message : String(e))) return false
    throw e
  }
}

export const shareFile = async (name: string, content: Blob) => shareUri(await copyToShare(name, content), name)
