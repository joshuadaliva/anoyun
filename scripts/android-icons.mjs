// Makes the Android app's icons from public/icon.svg. Run again if the logo changes: npm run icons:android
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import sharp from 'sharp'

const RES = 'android/app/src/main/res'
const ORANGE = '#f97316'
const DENSITY = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 }
const svg = await readFile('public/icon.svg')
const clear = { r: 0, g: 0, b: 0, alpha: 0 }

const logo = (px) => sharp(svg, { density: 300 }).resize(px, px).png().toBuffer()

/** Only the white drawing, on nothing: Android tints it itself (status bar, themed icons) */
async function white(px) {
  const { data, info } = await sharp(await logo(px)).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  // Orange has almost no blue and white is all blue, so blue says how white a pixel is
  for (let i = 0; i < data.length; i += 4) {
    const w = Math.min(1, Math.max(0, (data[i + 2] - 22) / 233))
    data[i + 3] = Math.round(data[i + 3] * w)
    data[i] = data[i + 1] = data[i + 2] = 255
  }
  return sharp(data, { raw: info }).png().toBuffer()
}

const centered = (img, px) => sharp({ create: { width: px, height: px, channels: 4, background: clear } })
  .composite([{ input: img, gravity: 'centre' }]).png().toBuffer()

for (const [name, k] of Object.entries(DENSITY)) {
  const mip = `${RES}/mipmap-${name}`, draw = `${RES}/drawable-${name}`
  await mkdir(mip, { recursive: true })
  await mkdir(draw, { recursive: true })
  const full = Math.round(108 * k), art = Math.round(66 * k), old = Math.round(48 * k), bar = Math.round(24 * k)
  // Adaptive icon: 108dp canvas, and any phone's shape always shows the middle 66dp
  await writeFile(`${mip}/ic_launcher_foreground.png`, await centered(await logo(art), full))
  await writeFile(`${mip}/ic_launcher_monochrome.png`, await centered(await white(art), full))
  await writeFile(`${mip}/ic_launcher.png`, await logo(old))
  const circle = Buffer.from(`<svg width="${old}" height="${old}"><circle cx="${old / 2}" cy="${old / 2}" r="${old / 2}" fill="${ORANGE}"/></svg>`)
  await writeFile(`${mip}/ic_launcher_round.png`, await sharp(circle).composite([{ input: await logo(Math.round(old * 0.72)), gravity: 'centre' }]).png().toBuffer())
  await writeFile(`${draw}/ic_stat_anoyun.png`, await white(bar))
}
console.log('Android icons made.')
