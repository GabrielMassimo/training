// Baut die stehende Figur für die Statistik: eine Körperhälfte als Netz, dazu Muskeln, Licht und
// gezeichnete Linien, nach src/body/koerper-stand.bin.
// Aufruf: node scripts/make-figure.mjs (dauert etwa eine halbe Minute). Nötig nur, wenn sich in
// scripts/body/figure.mjs oder strokes.mjs etwas ändert.
// Zum Ausprobieren: --entwurf rechnet gröber, --nach=<Ordner> schreibt woandershin.
//
// Ablauf: Aus den Formeln entsteht ein Netz der linken Körperhälfte. Jeder Punkt rückt auf die wahre
// Oberfläche und bekommt seine Senkrechte, den Muskel, zu dem er gehört, den Abstand zu dessen Rand
// und wie viel Licht ihn erreicht. Die rechte Hälfte entsteht erst beim Laden durch Spiegeln.

import { writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { MUSCLE_ORDER } from '../src/body/muscles3d.ts'
import { PARTS, ZONES, compile, distance, near, single } from './body/figure.mjs'
import { LINES, RINGS } from './body/strokes.mjs'

const DRAFT = process.argv.includes('--entwurf')
const OUT = process.argv.find((a) => a.startsWith('--nach='))?.slice(7)
const FINE = DRAFT ? 1.5 : 1
const began = Date.now()
const clock = () => `${((Date.now() - began) / 1000).toFixed(1)} s`

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const parts = PARTS.map((p) => ({ ...p, forms: compile(p.forms), paint: compile(p.paint ?? p.forms) }))
const [skin, hair, shorts] = parts

/** Die Stücke des Netzes: Hand, Fuß und Kopf brauchen kleinere Maschen als der Rumpf. */
const inHand = (p) => dot(sub(p, ZONES.hand.at), ZONES.hand.dir)
const PIECES = [
  { part: skin, cell: 0.0058, keep: (p) => !(inHand(p) > 0.006 && p[0] > 0.24) && p[1] > ZONES.foot.below - 0.006 && p[1] < ZONES.head.above + 0.006, lo: [0, 0.09, -0.16], hi: [0.36, 1.58, 0.15] },
  { part: skin, cell: 0.0036, keep: (p) => inHand(p) > 0 && p[0] > 0.24, lo: [0.26, 0.66, -0.06], hi: [0.4, 0.91, 0.13] },
  { part: skin, cell: 0.0046, keep: (p) => p[1] < ZONES.foot.below, lo: [0.05, -0.006, -0.13], hi: [0.21, 0.125, 0.2] },
  { part: skin, cell: 0.0044, keep: (p) => p[1] > ZONES.head.above, lo: [0, 1.545, -0.13], hi: [0.1, 1.82, 0.13] },
  { part: hair, cell: 0.0046, keep: () => true, lo: [0, 1.6, -0.13], hi: [0.1, 1.83, 0.11] },
  { part: shorts, cell: 0.0062, keep: () => true, lo: [0, 0.72, -0.16], hi: [0.23, 1.04, 0.13] },
]

/** Netz aus der Formel („surface nets"): in jedem Würfel, durch den die Oberfläche geht, ein Punkt. */
function buildMesh({ part, cell: wanted, lo, hi }) {
  const cell = wanted * FINE
  // Die erste Spalte liegt mitten auf der Körperachse. Ihre Punkte landen dadurch genau auf x = 0,
  // und die gespiegelte Hälfte schließt ohne Naht an.
  const from = lo[0] === 0 ? [-cell / 2, lo[1], lo[2]] : lo
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - from[i]) / cell) + 1)
  const at = (x, y, z) => x + n[0] * (y + n[1] * z)
  const field = new Float32Array(n[0] * n[1] * n[2]).fill(1)
  const forms = new Array(field.length)
  const B = 6
  const R = (B / 2) * cell * Math.sqrt(3)
  for (let z = 0; z < n[2]; z += B)
    for (let y = 0; y < n[1]; y += B)
      for (let x = 0; x < n[0]; x += B) {
        const c = [from[0] + (x + B / 2) * cell, from[1] + (y + B / 2) * cell, from[2] + (z + B / 2) * cell]
        const d = distance(part.forms, ...c)
        const close = Math.abs(d) < R * 1.6 + 0.02
        const some = close ? near(part.forms, ...c, R + cell) : null
        for (let k = z; k < Math.min(z + B, n[2]); k++)
          for (let j = y; j < Math.min(y + B, n[1]); j++)
            for (let i = x; i < Math.min(x + B, n[0]); i++) {
              const o = at(i, j, k)
              field[o] = close ? distance(some, from[0] + i * cell, from[1] + j * cell, from[2] + k * cell) : d
              forms[o] = some
            }
      }
  const id = new Int32Array(field.length).fill(-1)
  const points = []
  const own = []
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]
  for (let z = 0; z < n[2] - 1; z++)
    for (let y = 0; y < n[1] - 1; y++)
      for (let x = 0; x < n[0] - 1; x++) {
        const v = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => field[at(x + (c & 1), y + ((c >> 1) & 1), z + (c >> 2))])
        const inside = v.filter((d) => d < 0).length
        if (inside === 0 || inside === 8) continue
        const s = [0, 0, 0]
        let m = 0
        for (const [a, b] of E) {
          if (v[a] < 0 === v[b] < 0) continue
          const t = v[a] / (v[a] - v[b])
          s[0] += (a & 1) + t * ((b & 1) - (a & 1))
          s[1] += ((a >> 1) & 1) + t * (((b >> 1) & 1) - ((a >> 1) & 1))
          s[2] += (a >> 2) + t * ((b >> 2) - (a >> 2))
          m++
        }
        id[at(x, y, z)] = points.length
        // In der ersten Spalte genau auf der Körperachse, auch wenn das Rechnen winzige Reste lässt
        points.push([lo[0] === 0 && x === 0 ? 0 : from[0] + (x + s[0] / m) * cell, from[1] + (y + s[1] / m) * cell, from[2] + (z + s[2] / m) * cell])
        own.push(forms[at(x, y, z)] ?? part.forms)
      }
  const faces = []
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return
    const l = (p, q) => Math.hypot(...sub(points[p], points[q]))
    // Entlang der kürzeren Diagonale teilen
    const t = l(a, c) < l(b, d) ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]]
    for (const [i, j, k] of t) faces.push(flip ? [i, k, j] : [i, j, k])
  }
  for (let z = 1; z < n[2] - 1; z++)
    for (let y = 1; y < n[1] - 1; y++)
      for (let x = 0; x < n[0] - 1; x++) {
        const s = field[at(x, y, z)] < 0
        // Quer zur Körperachse gibt es keine Fläche: Dort schließt die andere Hälfte an.
        if (!(x === 0 && lo[0] === 0) && s !== field[at(x + 1, y, z)] < 0)
          quad(id[at(x, y - 1, z - 1)], id[at(x, y, z - 1)], id[at(x, y, z)], id[at(x, y - 1, z)], !s)
        if (x === 0) continue
        if (s !== field[at(x, y + 1, z)] < 0)
          quad(id[at(x - 1, y, z - 1)], id[at(x - 1, y, z)], id[at(x, y, z)], id[at(x, y, z - 1)], !s)
        if (s !== field[at(x, y, z + 1)] < 0)
          quad(id[at(x - 1, y - 1, z)], id[at(x, y - 1, z)], id[at(x, y, z)], id[at(x - 1, y, z)], !s)
      }
  return { points, faces, own }
}

const EPS = 0.0006
/** Richtung, in die der Abstand wächst: an der Oberfläche die Senkrechte */
function gradient(forms, p) {
  const g = [0, 1, 2].map((i) => {
    const a = [...p]
    const b = [...p]
    a[i] += EPS
    b[i] -= EPS
    return distance(forms, ...a) - distance(forms, ...b)
  })
  const n = Math.hypot(...g) || 1
  return g.map((v) => v / n)
}
function settle(forms, p, rounds) {
  const middle = Math.abs(p[0]) < 1e-6
  for (let i = 0; i < rounds; i++) {
    const d = distance(forms, ...p)
    if (Math.abs(d) < 0.00003) break
    const g = gradient(forms, p)
    const s = Math.max(-0.01, Math.min(0.01, d)) * 0.95
    for (let a = middle ? 1 : 0; a < 3; a++) p[a] -= g[a] * s
  }
  if (middle) p[0] = 0
}

// ---------------------------------------------------------------- Netz

const mesh = { points: [], normals: [], own: [], part: [], faces: [] }
for (const piece of PIECES) {
  const { points, faces, own } = buildMesh(piece)
  const gone = points.map((p) => {
    if (!piece.keep(p)) return true
    // Was unter Hose oder Haaren liegt, sieht niemand.
    return piece.part === skin && (distance(shorts.forms, ...p) < -0.009 || distance(hair.forms, ...p) < -0.007)
  })
  const used = new Map()
  const base = mesh.points.length
  for (const t of faces) {
    if (t.every((i) => gone[i])) continue
    mesh.faces.push(
      t.map((i) => {
        if (!used.has(i)) {
          used.set(i, base + used.size)
          const p = points[i]
          settle(own[i], p, 6)
          mesh.points.push(p)
          mesh.normals.push(gradient(own[i], p))
          mesh.own.push(own[i])
          mesh.part.push(piece.part)
        }
        return used.get(i)
      }),
    )
  }
  console.log(piece.part.name.padEnd(6), String(used.size).padStart(6), 'Punkte', clock())
}
const N = mesh.points.length
const around = Array.from({ length: N }, () => new Set())
for (const [a, b, c] of mesh.faces) {
  around[a].add(b).add(c)
  around[b].add(a).add(c)
  around[c].add(a).add(b)
}
const nearby = around.map((s) => [...s])

// Wo ein Band um die Ecke geht, bleiben feine Rippen zurück. Etwas Glätten nimmt sie weg.
const calmV = (list, share, sure) =>
  list.map((v, i) => {
    const m = nearby[i]
    if (!m.length) return v
    const out = [0, 1, 2].map((a) => v[a] * (1 - share) + (m.reduce((s, j) => s + list[j][a], 0) / m.length) * share)
    // Die Punkte auf der Körperachse gehören zu beiden Hälften und bleiben dort.
    if (Math.abs(mesh.points[i][0]) < 1e-6) out[0] = sure === 'n' ? 0 : v[0]
    return out
  })
/** Am Rand eines Stücks fehlen Nachbarn auf einer Seite, dort bleibt alles, wie es ist. */
const uses = new Map()
for (const t of mesh.faces) for (let k = 0; k < 3; k++) {
  const e = [t[k], t[(k + 1) % 3]].sort((a, b) => a - b).join()
  uses.set(e, (uses.get(e) ?? 0) + 1)
}
const border = new Set()
for (const [e, n] of uses) if (n === 1) for (const i of e.split(',')) if (Math.abs(mesh.points[i][0]) > 1e-6) border.add(Number(i))
for (let round = 0; round < 2; round++) mesh.points = calmV(mesh.points, 0.45, 'p').map((p, i) => (border.has(i) ? mesh.points[i] : p))
for (let round = 0; round < 3; round++) mesh.normals = calmV(mesh.normals, 0.55, 'n').map((n, i) => (border.has(i) ? mesh.normals[i] : n))
mesh.normals = mesh.normals.map((n) => {
  const l = Math.hypot(...n) || 1
  return n.map((v) => v / l)
})

// ---------------------------------------------------------------- Muskeln

/** Zu welchem Muskel ein Punkt gehört, und wie knapp: die zwei nächsten mit ihrem Abstand */
function claim(part, own, p) {
  const list = new Map([[0, 1e9]])
  for (const f of part === shorts ? part.paint : own) {
    if (f.cut || f.kind === 2) continue
    const m = f.muscle ? MUSCLE_ORDER.indexOf(f.muscle) + 1 : 0
    // Auf der Hose zählt kein Stoff, nur was darunter liegt.
    const d = single(f, ...p) + (m ? 0 : part === shorts ? 0.03 : 0.0045 + (f.deep ?? 0))
    if (d < (list.get(m) ?? 1e9)) list.set(m, d)
  }
  if (part === shorts) list.set(0, 0.026)
  const top = [...list].sort((a, b) => a[1] - b[1])
  return { list, id: top[0][0] }
}
const claims = mesh.points.map((p, i) => (mesh.part[i] === hair ? { list: new Map([[0, 0]]), id: 0 } : claim(mesh.part[i], mesh.own[i], p)))

// Kleine Inseln ohne Muskel mitten in anderen, etwa zwischen Brust und Rippen, sähen in der Farbe aus wie
// Löcher. Sie gehen an die Muskeln ringsum.
{
  const seen = new Uint8Array(N)
  for (let i = 0; i < N; i++) {
    if (seen[i] || claims[i].id !== 0 || mesh.part[i] !== skin) continue
    const island = [i]
    seen[i] = 1
    for (let k = 0; k < island.length; k++)
      for (const j of nearby[island[k]])
        if (!seen[j] && claims[j].id === 0 && mesh.part[j] === skin) {
          seen[j] = 1
          island.push(j)
        }
    if (island.length > 260 / FINE ** 2 || island.some((j) => border.has(j))) continue
    for (const j of island) {
      claims[j].list.delete(0)
      const next = [...claims[j].list].sort((a, b) => a[1] - b[1])[0]
      if (next) claims[j].id = next[0]
    }
  }
}

// Abstand zum Rand des Muskels, über die Oberfläche gemessen: Der Rand liegt dort, wo zwei Muskeln
// gleich nah sind. Von dort breitet sich der Abstand von Punkt zu Punkt aus.
const rim = new Float32Array(N).fill(1)
const other = new Uint8Array(N)
const queue = []
mesh.points.forEach((p, i) => {
  for (const j of nearby[i]) {
    if (claims[i].id === claims[j].id) continue
    const [a, b] = [claims[i].id, claims[j].id]
    const di = (claims[i].list.get(b) ?? 0.03) - (claims[i].list.get(a) ?? 0)
    const dj = (claims[j].list.get(a) ?? 0.03) - (claims[j].list.get(b) ?? 0)
    const t = Math.max(0, di) / (Math.max(0, di) + Math.max(0, dj) + 1e-9)
    const l = Math.hypot(...sub(p, mesh.points[j])) * t
    if (l < rim[i]) {
      rim[i] = l
      other[i] = b
    }
  }
  if (rim[i] < 1) queue.push(i)
})
for (let round = 0; round < 40; round++)
  for (let i = 0; i < N; i++)
    for (const j of nearby[i]) {
      if (claims[i].id !== claims[j].id) continue
      const l = rim[j] + Math.hypot(...sub(mesh.points[i], mesh.points[j]))
      if (l < rim[i] - 1e-6) {
        rim[i] = l
        other[i] = other[j]
      }
    }

// Die Ränder glätten, sonst folgen sie zackig den Maschen des Netzes. Jenseits des Rands zählt der
// Abstand des Nachbarmuskels negativ. Kippt ein Punkt dabei auf die andere Seite, wechselt er den Muskel.
for (let round = 0; round < 22; round++) {
  const was = rim.slice()
  const own = claims.map((c) => c.id)
  const beside = other.slice()
  for (let i = 0; i < N; i++) {
    let sum = 0
    let n = 0
    for (const j of nearby[i]) {
      if (own[j] === own[i]) sum += was[j]
      else if (own[j] === beside[i]) sum -= was[j]
      else continue
      n++
    }
    if (n < 3 || was[i] > 0.02) continue
    const v = was[i] * 0.4 + (sum / n) * 0.6
    rim[i] = Math.abs(v)
    if (v < 0) {
      claims[i].id = beside[i]
      other[i] = own[i]
    }
  }
}

// ---------------------------------------------------------------- Licht

/** Der ganze Körper als grobes Raster: Für das Licht reicht das und geht viel schneller. */
const G = 0.0075
const box = { lo: [-0.42, -0.02, -0.3], n: [113, 252, 85] }
const grid = new Float32Array(box.n[0] * box.n[1] * box.n[2])
{
  const [nx, ny, nz] = box.n
  const B = 6
  const R = (B / 2) * G * Math.sqrt(3)
  for (let z = 0; z < nz; z += B)
    for (let y = 0; y < ny; y += B)
      for (let x = (nx - 1) / 2; x < nx; x += B) {
        const c = [box.lo[0] + (x + B / 2) * G, box.lo[1] + (y + B / 2) * G, box.lo[2] + (z + B / 2) * G]
        const lists = parts.map((p) => near(p.forms, ...c, R + G))
        for (let k = z; k < Math.min(z + B, nz); k++)
          for (let j = y; j < Math.min(y + B, ny); j++)
            for (let i = x; i < Math.min(x + B, nx); i++) {
              const q = [box.lo[0] + i * G, box.lo[1] + j * G, box.lo[2] + k * G]
              const d = Math.min(...lists.map((l) => distance(l, ...q)))
              grid[i + nx * (j + ny * k)] = d
              grid[nx - 1 - i + nx * (j + ny * k)] = d
            }
      }
}
function world(x, y, z) {
  const [nx, ny, nz] = box.n
  const a = Math.min(nx - 1.001, Math.max(0, (x - box.lo[0]) / G))
  const b = Math.min(ny - 1.001, Math.max(0, (y - box.lo[1]) / G))
  const c = Math.min(nz - 1.001, Math.max(0, (z - box.lo[2]) / G))
  const i = Math.floor(a), j = Math.floor(b), k = Math.floor(c)
  const u = a - i, v = b - j, w = c - k
  const g = (p, q, r) => grid[i + p + nx * (j + q + ny * (k + r))]
  const mix = (s, t, f) => s + (t - s) * f
  return mix(mix(mix(g(0, 0, 0), g(1, 0, 0), u), mix(g(0, 1, 0), g(1, 1, 0), u), v), mix(mix(g(0, 0, 1), g(1, 0, 1), u), mix(g(0, 1, 1), g(1, 1, 1), u), v), w)
}
const RAYS = DRAFT ? 14 : 32
const DIRS = Array.from({ length: RAYS }, (_, i) => {
  const y = 1 - (i + 0.5) / RAYS
  const a = i * 2.399963
  const r = Math.sqrt(1 - y * y)
  return [r * Math.cos(a), y, r * Math.sin(a)]
})
const REACH = [0.018, 0.045, 0.1, 0.19]
/** Wie frei der Himmel über einem Punkt ist: 1 = offen, 0 = verdeckt */
function openness(p, n) {
  const t = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const c = cross(n, t)
  const l = Math.hypot(...c)
  const u = c.map((v) => v / l)
  const v = cross(n, u)
  let open = 0
  let total = 0
  for (const d of DIRS) {
    const w = [0, 1, 2].map((i) => u[i] * d[0] + n[i] * d[1] + v[i] * d[2])
    let vis = 1
    for (const r of REACH) {
      const y = p[1] + w[1] * r + n[1] * 0.005
      const free = world(p[0] + w[0] * r + n[0] * 0.005, y, p[2] + w[2] * r + n[2] * 0.005)
      vis = Math.min(vis, free / (r * 0.6), (y * 1.4 + r * 0.25) / (r * 0.6))
      if (vis <= 0) break
    }
    open += Math.max(0, vis) * d[1]
    total += d[1]
  }
  return open / total
}
const calmed = (values, share) =>
  values.map((v, i) => (nearby[i].length ? v * (1 - share) + (nearby[i].reduce((s, j) => s + values[j], 0) / nearby[i].length) * share : v))
let light = Array.from(mesh.points, (p, i) => openness(p, mesh.normals[i]))
light = calmed(light, 0.5)
// Zwischen den Fingern ist fast überall Schatten. So klein gezeichnet würde die Hand davon nur schwarz.
light = light.map((v, i) => (inHand(mesh.points[i]) > -0.01 && mesh.points[i][0] > 0.24 ? 0.55 + v * 0.45 : v))
/** Rinne oder Wölbung: Wie weit weg ist die Oberfläche ein kleines Stück davor? 0,5 = glatt, darunter Rinne */
const hollow = calmed(
  mesh.points.map((p, i) => {
    const n = mesh.normals[i]
    let sum = 0
    for (const h of [0.008, 0.016]) sum += distance(mesh.own[i], p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h) / h - 1
    // In der anderen Richtung: Über einer Kuppe ist der Weg nach innen kürzer.
    for (const h of [0.008]) sum -= -distance(mesh.own[i], p[0] - n[0] * h, p[1] - n[1] * h, p[2] - n[2] * h) / h - 1
    return Math.max(0, Math.min(1, 0.5 + sum * 1.1))
  }),
  0.35,
)
console.log('Licht', clock())

// ---------------------------------------------------------------- Gezeichnete Linien

/** Weiche Kurve durch alle Punkte, gleichmäßig in kurze Stücke geteilt */
function trace(points, step) {
  const fine = []
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b, c, d] = [points[i - 1] ?? points[i], points[i], points[i + 1], points[i + 2] ?? points[i + 1]]
    for (let k = 0; k < 24; k++) {
      const t = k / 24
      fine.push(b.map((_, j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)))
    }
  }
  fine.push(points[points.length - 1])
  const far = [0]
  for (let i = 1; i < fine.length; i++) far.push(far[i - 1] + Math.hypot(...fine[i].map((v, j) => v - fine[i - 1][j])))
  const all = far[far.length - 1]
  const n = Math.max(4, Math.round(all / step))
  let at = 0
  return Array.from({ length: n + 1 }, (_, i) => {
    const want = (all * i) / n
    while (at < fine.length - 2 && far[at + 1] < want) at++
    const t = (want - far[at]) / (far[at + 1] - far[at] || 1)
    return fine[at].map((v, j) => v + (fine[at + 1][j] - v) * Math.min(1, t))
  })
}
const FORMS = { haut: skin.forms, hose: shorts.forms, haare: hair.forms }
/** Legt eine Linie auf die Oberfläche: von außen in Blickrichtung heran, bis der Körper berührt ist. */
const lines = [
  ...LINES.map((l) => {
    const a = (l.from * Math.PI) / 180
    const forms = FORMS[l.on]
    const points = trace(l.points, 0.006).map(([u, v]) => {
      const p = [u * Math.cos(a) + 0.3 * Math.sin(a), v, -u * Math.sin(a) + 0.3 * Math.cos(a)]
      for (let i = 0; i < 90; i++) {
        const d = distance(forms, ...p)
        if (d < 0.0002) break
        p[0] -= Math.sin(a) * d * 0.9
        p[2] -= Math.cos(a) * d * 0.9
      }
      return { p, n: gradient(forms, p) }
    })
    return { ...l, points }
  }),
  ...RINGS.map((r) => {
    const forms = FORMS[r.on]
    const count = r.half ? 48 : 84
    const points = Array.from({ length: count + 1 }, (_, i) => {
      const a = (i / count) * Math.PI * (r.half ? 1 : 2)
      const dir = [Math.sin(a), 0, Math.cos(a)]
      const p = [r.at[0] + dir[0] * r.radius[0], r.y - dir[2] * r.radius[1] * r.slope, r.at[1] + dir[2] * r.radius[1]]
      for (let k = 0; k < 40; k++) {
        const d = distance(forms, ...p)
        if (Math.abs(d) < 0.0002) break
        p[0] -= dir[0] * d * 0.8
        p[2] -= dir[2] * d * 0.8
        p[1] = r.y - (p[2] - r.at[1]) * r.slope
      }
      return { p, n: gradient(forms, p) }
    })
    return { ...r, points }
  }),
]
console.log(lines.length, 'Linien', clock())

// ---------------------------------------------------------------- Datei schreiben

const lo = [0, 1, 2].map((i) => Math.min(...mesh.points.map((p) => p[i])))
const span = Math.max(...[0, 1, 2].map((i) => Math.max(...mesh.points.map((p) => p[i])) - lo[i]))
const byte = (v) => Math.max(0, Math.min(255, Math.round(v)))
/** Senkrechte in zwei Zahlen (Achteck-Abbildung) */
function fold([x, y, z]) {
  const s = Math.abs(x) + Math.abs(y) + Math.abs(z)
  let [u, v] = [x / s, y / s]
  if (z < 0) [u, v] = [(1 - Math.abs(v)) * (u < 0 ? -1 : 1), (1 - Math.abs(u)) * (v < 0 ? -1 : 1)]
  return [byte((u * 0.5 + 0.5) * 255), byte((v * 0.5 + 0.5) * 255)]
}
// Punkte und Dreiecke stehen als Unterschied zum vorigen da, Byte für Byte sortiert. Das packt sich kleiner.
const place = mesh.points.map((p) => p.map((v, a) => Math.round(((v - lo[a]) / span) * 65535)))
const ROW = 13
const rows = new Uint8Array(N * ROW)
const put = (c, f) => {
  for (let i = 0; i < N; i++) rows[c * N + i] = f(i)
}
for (let a = 0; a < 3; a++) {
  const step = (i) => (place[i][a] - (i ? place[i - 1][a] : 0)) & 65535
  put(a * 2, (i) => step(i) & 255)
  put(a * 2 + 1, (i) => step(i) >> 8)
}
const folded = mesh.normals.map(fold)
const change = (list) => (i) => (list[i] - (i ? list[i - 1] : 0)) & 255
put(6, change(folded.map((f) => f[0])))
put(7, change(folded.map((f) => f[1])))
put(8, change(light.map((v) => byte(v * 63) * 4)))
put(9, change(hollow.map((v) => byte(v * 63) * 4)))
put(10, (i) => claims[i].id + mesh.part[i].id * 32)
put(11, (i) => other[i])
/** Abstand zum Rand in Schritten von einem halben Millimeter, höchstens sechs Zentimeter */
put(12, change(Array.from(rim, (v) => Math.min(240, Math.round(v * 2000) * 2))))
const flat = mesh.faces.flat()
const T = flat.length
const index = new Uint8Array(T * 3)
flat.forEach((v, i) => {
  const step = v - (i >= 3 ? flat[i - 3] : 0)
  const code = step < 0 ? -step * 2 - 1 : step * 2
  index[i] = code & 255
  index[T + i] = (code >> 8) & 255
  index[2 * T + i] = code >> 16
})
const strokePoints = lines.flatMap((l) => l.points)
const drawn = new Uint16Array(strokePoints.length * 4)
strokePoints.forEach(({ p, n }, i) => {
  const f = fold(n)
  drawn.set([...p.map((v, a) => Math.max(0, Math.min(65535, Math.round(((v - lo[a]) / span) * 65535)))), f[0] + f[1] * 256], i * 4)
})
const head = {
  points: N,
  triangles: mesh.faces.length,
  lo,
  span,
  strokes: lines.map((l) => ({ count: l.points.length, width: l.width, press: l.press, both: l.both, taper: l.taper })),
}
const json = Buffer.from(JSON.stringify(head))
const start = Buffer.alloc(4)
start.writeUInt32LE(json.length)
const pad = Buffer.alloc((4 - ((4 + json.length) % 4)) % 4, 32)
const raw = Buffer.concat([start, json, pad, Buffer.from(drawn.buffer), Buffer.from(rows), Buffer.from(index)])
const packed = gzipSync(raw, { level: 9 })
writeFileSync(OUT ? `${OUT}/koerper-stand.bin` : new URL('../src/body/koerper-stand.bin', import.meta.url), packed)
console.log(N, 'Punkte je Hälfte,', mesh.faces.length, 'Dreiecke,', (packed.length / 1000).toFixed(0), 'kB, fertig nach', clock())
