/** Shrink photos before saving so the on-device database stays small. */
export async function compressImage(file: Blob, max = 1600, quality = 0.82): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file)
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
    const w = Math.round(bmp.width * scale)
    const h = Math.round(bmp.height * scale)
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    canvas.getContext('2d', { willReadFrequently: true })!.drawImage(bmp, 0, 0, w, h)
    bmp.close()
    // Not canvas.toBlob: phones do that in the background, and it took 3 seconds a photo instead of 0.2
    const url = canvas.toDataURL('image/jpeg', quality)
    const bytes = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0))
    return bytes.length && bytes.length < file.size ? new Blob([bytes], { type: 'image/jpeg' }) : file
  } catch {
    return file
  }
}
