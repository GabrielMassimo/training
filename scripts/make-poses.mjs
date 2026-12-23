// Zeichnet die kleinen Bilder der Dehnübungen für die Auswahl der Runden (src/images/dehnen/): jede
// Figur einmal in der Dehnung, so wie sie im Dehn-Bildschirm aussieht. Ohne leuchtende Stelle.
//   npm run poses                alle
//   npm run poses -- hund kobra  nur diese
// Braucht Microsoft Edge und die fertigen Dateien haltung-<name>.bin (npm run body).
import { mkdirSync } from 'node:fs'
import sharp from 'sharp'
import { createServer } from 'vite'
import { open } from './browser.mjs'
import { MOTIONS } from '../src/body/motions.ts'

/** Größe im Bildschirm (CSS-Pixel). Gespeichert wird dreimal so fein. */
const [W, H] = [118, 92]
/** So viel größer wird gezeichnet und dann verkleinert. Das macht die Striche feiner. */
const FINE = 1.6
const OUT = 'src/images/dehnen'
const names = process.argv.slice(2)
if (names.length === 0) names.push(...Object.keys(MOTIONS))

const server = await createServer({ server: { port: 5199 }, logLevel: 'error' })
await server.listen()
const page = await open({ w: 402, h: 874, dpr: 3 })
mkdirSync(OUT, { recursive: true })
try {
  await page.goto('http://localhost:5199/')
  // Nur die Farben der App, nicht die App selbst
  await page.eval(`document.body.innerHTML = '<div class="wn"></div>'; await import('/src/walnut.css')`)
  for (const name of names) {
    const url = await page.eval(`
      const { MOTIONS } = await import('/src/body/motions.ts')
      const { createScene, loadMesh, loadPoses } = await import('/src/body/scene.ts')
      const canvas = document.createElement('canvas')
      canvas.style.cssText = 'position:fixed;left:0;top:0;width:${W * FINE}px;height:${H * FINE}px;z-index:99'
      document.querySelector('.wn').append(canvas)
      const scene = await createScene(canvas, await loadMesh('/src/body/koerper.bin'))
      const motion = MOTIONS['${name}']
      scene.use(motion, await loadPoses('/src/body/haltung-${name}.bin'))
      const { around, above, target, wide, high } = motion.view
      const distance = Math.max(high, wide / ${W / H}) / 0.4617
      scene.draw({ body: motion.body(motion.end, 0), way: motion.end, breath: 0, glow: [0, 0], around, above, target, distance, mirrored: false })
      const url = canvas.toDataURL('image/png')
      scene.dispose()
      canvas.remove()
      return url`)
    const png = Buffer.from(url.split(',')[1], 'base64')
    const info = await sharp(png).resize(W * 3, H * 3).webp({ quality: 82 }).toFile(`${OUT}/${name}.webp`)
    console.log(name, Math.round(info.size / 1024), 'kB')
  }
} finally {
  await page.close()
  await server.close()
}
