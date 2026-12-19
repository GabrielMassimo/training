// Erzeugt aus public/icon.svg die PNG-Icons für Homescreen und Installation.
// Aufruf: npm run icons (nur nötig, wenn sich icon.svg ändert)
import { mkdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const svg = await readFile(join(root, 'public', 'icon.svg'))
const outDir = join(root, 'public', 'icons')
await mkdir(outDir, { recursive: true })

const sizes = {
  'apple-touch-icon.png': 180,
  'icon-192.png': 192,
  'icon-512.png': 512,
}

for (const [name, size] of Object.entries(sizes)) {
  await sharp(svg, { density: 300 })
    .resize(size, size)
    .flatten({ background: '#F6F2E6' })
    .png()
    .toFile(join(outDir, name))
  console.log(`${name} (${size} px)`)
}
