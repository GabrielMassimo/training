// Baut den Körper für die Dehnübungen: das Netz nach src/body/koerper.bin und je Übung seine Form in
// ihren Haltungen nach src/body/haltung-<name>.bin.
// Aufruf: npm run body (dauert etwa zwei Minuten). Nötig nur, wenn sich in scripts/body/shape.mjs die
// Form oder in src/body/ eine Bewegung ändert. Hat sich nur eine Übung geändert, reicht zum Beispiel
// npm run body -- --uebung=gesaess
//
// Ablauf: Aus den Formeln entsteht ein Netz in einer lockeren Haltung. Für jeden festen Punkt einer
// Bewegung (`keys`) wird jeder Netzpunkt auf die wahre Oberfläche gerückt, damit Knie, Hüfte
// und Ellenbogen beim Beugen nicht einknicken. Dazu kommt, wie viel Licht jede Stelle erreicht.

import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { gunzipSync, gzipSync } from 'node:zlib'
import { turn, unit } from '../src/body/math.ts'
import { BONES, setBody } from '../src/body/rig.ts'
import { MOTIONS } from '../src/body/motions.ts'
import { compile, distance, frames, HEMS, PARTS, hemPoint } from './body/shape.mjs'

/** Zum Ausprobieren: gröber und viel schneller (node scripts/make-body.mjs --entwurf) */
const DRAFT = process.argv.includes('--entwurf')
/** Zum Ausprobieren: nur einzelne Teile, zum Beispiel --teile=head,hair */
const ONLY = process.argv.find((a) => a.startsWith('--teile='))?.slice(8).split(',')
/** Nur diese Übungen rechnen, zum Beispiel --uebung=gesaess,brust */
const CHOSEN = process.argv.find((a) => a.startsWith('--uebung='))?.slice(9).split(',')
/** Zum Ausprobieren: in einen anderen Ordner schreiben */
const OUT = process.argv.find((a) => a.startsWith('--nach='))?.slice(7)
const allParts = PARTS.map((p) => ({ ...p, prims: compile(p.prims) }))
const parts = PARTS.filter((p) => !ONLY || ONLY.includes(p.name)).map((p) => ({ ...p, cell: p.cell * (DRAFT ? 1.5 : 1), prims: compile(p.prims) }))

// Die lockere Haltung, in der das Netz entsteht: alles halb gebeugt, Arme und Beine abgespreizt.
const bindBody = setBody({
  root: [0, 1, 0],
  turn: {},
  legs: {
    L: { ankle: [0.27, 0.42, 0.06], pole: [0.35, 0, 1], foot: turn([1, 0, 0], 30) },
    R: { ankle: [-0.27, 0.42, 0.06], pole: [-0.35, 0, 1], foot: turn([1, 0, 0], 30) },
  },
  arms: {
    L: { wrist: [0.5, 1.13, 0.13], pole: [0.5, -0.3, -1], hand: turn([0, 0, 1], 32) },
    R: { wrist: [-0.5, 1.13, 0.13], pole: [-0.5, -0.3, -1], hand: turn([0, 0, 1], -32) },
  },
})
const BIND = frames(bindBody, BONES)
const NAMES = Object.keys(MOTIONS).filter((name) => !CHOSEN || CHOSEN.includes(name))
/** Alle Haltungen hintereinander, eine Übung nach der anderen */
const KEYS = NAMES.flatMap((name) => MOTIONS[name].keys.map((s) => frames(MOTIONS[name].body(s, 0), BONES)))

/** Aus den Achsen eines Knochens in den Raum */
const frameTurn = (f, bone, v) =>
  [0, 1, 2].map((i) => f[bone * 12 + i * 3] * v[0] + f[bone * 12 + i * 3 + 1] * v[1] + f[bone * 12 + i * 3 + 2] * v[2])
const frameApply = (f, bone, v) => frameTurn(f, bone, v).map((x, i) => x + f[bone * 12 + 9 + i])

const EPS = 0.0007
/** Richtung, in die der Abstand wächst: an der Oberfläche die Senkrechte */
function gradient(prims, f, p, side) {
  const g = [0, 1, 2].map((i) => {
    const a = [...p]
    const b = [...p]
    a[i] += EPS
    b[i] -= EPS
    return distance(prims, f, a[0], a[1], a[2], undefined, side) - distance(prims, f, b[0], b[1], b[2], undefined, side)
  })
  const n = Math.hypot(...g) || 1
  return [g[0] / n, g[1] / n, g[2] / n]
}
function settle(prims, f, p, side, rounds) {
  for (let i = 0; i < rounds; i++) {
    const d = distance(prims, f, p[0], p[1], p[2], undefined, side)
    if (Math.abs(d) < 0.00005) break
    const g = gradient(prims, f, p, side)
    const s = Math.max(-0.02, Math.min(0.02, d)) * 0.95
    p[0] -= g[0] * s
    p[1] -= g[1] * s
    p[2] -= g[2] * s
  }
}

/** Netz aus der Formel („surface nets"): in jedem Würfel, durch den die Oberfläche geht, ein Punkt. */
function buildMesh(part) {
  const { prims, cell } = part
  const lo = [1e9, 1e9, 1e9]
  const hi = [-1e9, -1e9, -1e9]
  for (const p of prims) {
    if (p.minus || p.kind === 2) continue
    const o = p.bone * 12
    const r = p.kind === 1 ? Math.max(...p.r) : p.kind === 3 ? p.r[0] + p.r[1] : Math.max(p.ra, p.rb)
    for (const q of p.b ? [p.a, p.b] : [p.a])
      for (let i = 0; i < 3; i++) {
        const w = BIND[o + i * 3] * q[0] + BIND[o + i * 3 + 1] * q[1] + BIND[o + i * 3 + 2] * q[2] + BIND[o + 9 + i]
        lo[i] = Math.min(lo[i], w - r - 0.02)
        hi[i] = Math.max(hi[i], w + r + 0.02)
      }
  }
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / cell) + 1)
  const at = (x, y, z) => x + n[0] * (y + n[1] * z)
  const field = new Float32Array(n[0] * n[1] * n[2]).fill(1)
  // Erst grob schauen, dann nur in der Nähe der Oberfläche genau rechnen
  const B = 6
  for (let z = 0; z < n[2]; z += B)
    for (let y = 0; y < n[1]; y += B)
      for (let x = 0; x < n[0]; x += B) {
        const c = distance(prims, BIND, lo[0] + (x + B / 2) * cell, lo[1] + (y + B / 2) * cell, lo[2] + (z + B / 2) * cell)
        const near = Math.abs(c) < cell * B * 1.5 + 0.02
        for (let k = z; k < Math.min(z + B, n[2]); k++)
          for (let j = y; j < Math.min(y + B, n[1]); j++)
            for (let i = x; i < Math.min(x + B, n[0]); i++)
              field[at(i, j, k)] = near ? distance(prims, BIND, lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell) : c
      }
  const id = new Int32Array(field.length).fill(-1)
  const points = []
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
        points.push([lo[0] + (x + s[0] / m) * cell, lo[1] + (y + s[1] / m) * cell, lo[2] + (z + s[2] / m) * cell])
      }
  const faces = []
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return
    // Entlang der kürzeren Diagonale teilen
    const l = (p, q) => Math.hypot(points[p][0] - points[q][0], points[p][1] - points[q][1], points[p][2] - points[q][2])
    const t = l(a, c) < l(b, d) ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]]
    for (const [i, j, k] of t) faces.push(flip ? [i, k, j] : [i, j, k])
  }
  for (let z = 1; z < n[2] - 1; z++)
    for (let y = 1; y < n[1] - 1; y++)
      for (let x = 1; x < n[0] - 1; x++) {
        const s = field[at(x, y, z)] < 0
        if (s !== field[at(x + 1, y, z)] < 0)
          quad(id[at(x, y - 1, z - 1)], id[at(x, y, z - 1)], id[at(x, y, z)], id[at(x, y - 1, z)], !s)
        if (s !== field[at(x, y + 1, z)] < 0)
          quad(id[at(x - 1, y, z - 1)], id[at(x - 1, y, z)], id[at(x, y, z)], id[at(x, y, z - 1)], !s)
        if (s !== field[at(x, y, z + 1)] < 0)
          quad(id[at(x - 1, y - 1, z)], id[at(x, y - 1, z)], id[at(x, y, z)], id[at(x - 1, y, z)], !s)
      }
  return { points, faces }
}

/** Wie stark jeder Knochen einen Punkt mitnimmt: die vier wichtigsten */
function weigh(part, p) {
  const list = new Float64Array(64)
  distance(part.prims, BIND, p[0], p[1], p[2], list)
  let min = 1e9
  part.prims.forEach((q, i) => {
    if (!q.minus && q.kind !== 2) min = Math.min(min, list[i])
  })
  const sum = new Map()
  part.prims.forEach((q, i) => {
    if (q.minus || q.kind === 2) return
    const w = Math.exp(-(list[i] - min) / (part.cloth ? 0.02 : 0.013))
    sum.set(q.bone, Math.max(sum.get(q.bone) ?? 0, w))
  })
  const top = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4)
  while (top.length < 4) top.push([0, 0])
  const total = top.reduce((s, t) => s + t[1], 0)
  return { bones: top.map((t) => t[0]), weights: top.map((t) => t[1] / total) }
}

/** Verschiebung jedes Knochens von der Netz-Haltung in die Haltung `f` */
function moves(f) {
  const out = new Float64Array(BONES.length * 12)
  for (let b = 0; b < BONES.length; b++) {
    const o = b * 12
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++)
        out[o + i * 3 + j] = f[o + i * 3] * BIND[o + j * 3] + f[o + i * 3 + 1] * BIND[o + j * 3 + 1] + f[o + i * 3 + 2] * BIND[o + j * 3 + 2]
    }
    for (let i = 0; i < 3; i++)
      out[o + 9 + i] = f[o + 9 + i] - out[o + i * 3] * BIND[o + 9] - out[o + i * 3 + 1] * BIND[o + 10] - out[o + i * 3 + 2] * BIND[o + 11]
  }
  return out
}
const blend = (m, v) => {
  const out = new Float64Array(12)
  for (let k = 0; k < 4; k++) for (let i = 0; i < 12; i++) out[i] += m[v.bones[k] * 12 + i] * v.weights[k]
  return out
}
const apply = (m, p) => [0, 1, 2].map((i) => m[i * 3] * p[0] + m[i * 3 + 1] * p[1] + m[i * 3 + 2] * p[2] + m[9 + i])
const inverse = (m) => {
  const [a, b, c, d, e, f, g, h, i] = m
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g
  const det = a * A + b * B + c * C
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((v) => v / det)
}
const by = (m, v) => [0, 1, 2].map((i) => m[i * 3] * v[0] + m[i * 3 + 1] * v[1] + m[i * 3 + 2] * v[2])

// ---------------------------------------------------------------- Licht

/** Richtungen, gleichmäßig über die Halbkugel verteilt */
const RAYS = DRAFT ? 9 : 20
const DIRS = Array.from({ length: RAYS }, (_, i) => {
  const y = 1 - (i + 0.5) / RAYS
  const a = i * 2.399963
  const r = Math.sqrt(1 - y * y)
  return [r * Math.cos(a), y, r * Math.sin(a)]
})
const REACH = [0.018, 0.05, 0.11, 0.21]

/** Grobe Kugel um jeden Teil, damit weit entfernte Teile nicht gerechnet werden müssen */
const solids = parts.filter((p) => !p.zones || p.zones[0].from !== undefined)
function balls(f) {
  return solids.map((part) => {
    const c = [0, 0, 0]
    const pts = part.prims.filter((p) => !p.minus && p.kind !== 2).map((p) => {
      const o = p.bone * 12
      const q = p.b ? p.a.map((v, i) => (v + p.b[i]) / 2) : p.a
      const half = p.b ? Math.hypot(...p.a.map((v, i) => v - p.b[i])) / 2 : 0
      const r = half + (p.kind === 1 ? Math.max(...p.r) : p.kind === 3 ? p.r[0] + p.r[1] : Math.max(p.ra, p.rb))
      return { w: [0, 1, 2].map((i) => f[o + i * 3] * q[0] + f[o + i * 3 + 1] * q[1] + f[o + i * 3 + 2] * q[2] + f[o + 9 + i]), r }
    })
    for (const p of pts) p.w.forEach((v, i) => (c[i] += v / pts.length))
    return { c, r: Math.max(...pts.map((p) => Math.hypot(...p.w.map((v, i) => v - c[i])) + p.r)) + 0.01 }
  })
}
function world(f, ball, x, y, z, limit) {
  let d = limit
  for (let i = 0; i < solids.length; i++) {
    const b = ball[i]
    const far = Math.hypot(x - b.c[0], y - b.c[1], z - b.c[2]) - b.r
    if (far >= d) continue
    d = Math.min(d, distance(solids[i].prims, f, x, y, z))
  }
  return d
}
/** Wie frei der Himmel über einem Punkt ist: 1 = offen, 0 = verdeckt */
function openness(f, ball, p, n) {
  const t = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
  const u = unit([n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]])
  const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]]
  let open = 0
  let total = 0
  for (const d of DIRS) {
    const w = [0, 1, 2].map((i) => u[i] * d[0] + n[i] * d[1] + v[i] * d[2])
    let vis = 1
    for (const r of REACH) {
      const y = p[1] + w[1] * r + n[1] * 0.004
      const body = world(f, ball, p[0] + w[0] * r + n[0] * 0.004, y, p[2] + w[2] * r + n[2] * 0.004, r * 0.6)
      const floor = y * 1.4 + r * 0.25
      vis = Math.min(vis, body / (r * 0.6), floor / (r * 0.6))
      if (vis <= 0) break
    }
    open += Math.max(0, vis) * d[1]
    total += d[1]
  }
  return open / total
}

// ---------------------------------------------------------------- Ein Punkt der Bewegung (läuft mehrfach nebeneinander)

function solveKey(k, mesh) {
  const f = KEYS[k]
  const m = moves(f)
  const ball = balls(f)
  const N = mesh.points.length
  const spots = new Array(N)
  const mats = new Array(N)
  for (let i = 0; i < N; i++) {
    mats[i] = blend(m, mesh.skin[i])
    spots[i] = apply(mats[i], mesh.points[i])
    if (!mesh.hem[i]) settle(parts[mesh.part[i]].prims, f, spots[i], mesh.side[i], 8)
  }
  // Zusammengeschobene Punkte etwas auseinanderziehen, danach wieder auf die Oberfläche legen
  for (let round = 0; round < 3; round++) {
    const next = spots.map((p, i) => {
      const near = mesh.near[i]
      if (near.length < 3 || mesh.hem[i]) return p
      const c = [0, 0, 0]
      for (const j of near) for (let a = 0; a < 3; a++) c[a] += spots[j][a] / near.length
      return p.map((v, a) => v + (c[a] - v) * 0.35)
    })
    next.forEach((p, i) => {
      if (!mesh.hem[i]) settle(parts[mesh.part[i]].prims, f, p, mesh.side[i], 3)
      spots[i] = p
    })
  }
  const delta = new Float32Array(N * 3)
  const normal = new Float32Array(N * 3)
  const light = new Float32Array(N)
  for (let i = 0; i < N; i++) {
    const g = mesh.hem[i] ? frameTurn(f, mesh.hem[i].bone, mesh.hem[i].out) : gradient(parts[mesh.part[i]].prims, f, spots[i], mesh.side[i])
    const inv = inverse(mats[i])
    const back = by(inv, [spots[i][0] - mats[i][9], spots[i][1] - mats[i][10], spots[i][2] - mats[i][11]])
    delta.set(back.map((v, a) => v - mesh.points[i][a]), i * 3)
    // Senkrechte so ablegen, dass sie nach dem Mitbewegen wieder stimmt
    normal.set(unit(by(inv, g)), i * 3)
    light[i] = openness(f, ball, spots[i], g)
  }
  // Ein wenig glätten: Einzelne Punkte sollen nicht heller oder dunkler sein als ihre Umgebung.
  const calm = light.map((v, i) => {
    const near = mesh.near[i].filter((j) => !mesh.hem[j] === !mesh.hem[i])
    return near.length ? v * 0.5 + (near.reduce((s, j) => s + light[j], 0) / near.length) * 0.5 : v
  })
  return { delta, normal, light: calm, low: Math.min(...spots.map((p) => p[1])) }
}

if (!isMainThread) {
  parentPort.on('message', (k) => parentPort.postMessage({ k, ...solveKey(k, workerData) }))
} else {
  const began = Date.now()
  const mesh = { points: [], faces: [], part: [], side: [], skin: [], hem: [] }
  parts.forEach((part, index) => {
    const { points, faces } = buildMesh(part)
    // Haut, die immer unter Stoff liegt, sieht niemand: weglassen
    const cloth = allParts.filter((p) => p.cloth)
    const hidden = points.map((p) => part.material === 0 && cloth.some((c) => distance(c.prims, BIND, ...p) < -0.012))
    const used = new Map()
    for (const zone of part.zones ?? []) {
      const o = BONES.indexOf(zone.bone) * 12
      points.forEach((p, i) => {
        const y = BIND[o + 1] * (p[0] - BIND[o + 9]) + BIND[o + 4] * (p[1] - BIND[o + 10]) + BIND[o + 7] * (p[2] - BIND[o + 11])
        if (zone.from !== undefined ? y < zone.from : y > zone.to) hidden[i] = true
      })
    }
    const keep = faces.filter((t) => !t.every((i) => hidden[i]))
    const base = mesh.points.length
    for (const t of keep)
      for (const i of t)
        if (!used.has(i)) {
          used.set(i, base + used.size)
          const p = [...points[i]]
          settle(part.prims, BIND, p, 0, 5)
          const hem = part.cloth ? hemPoint(part.prims, BIND, p, part.cell) : null
          mesh.hem.push(hem)
          if (hem) hem.at.forEach((_, a) => (p[a] = frameApply(BIND, hem.bone, hem.at)[a]))
          mesh.points.push(p)
          mesh.part.push(index)
          mesh.side.push(Math.abs(p[0]) < 0.012 ? 0 : Math.sign(p[0]))
          mesh.skin.push(hem ? { bones: [hem.bone, 0, 0, 0], weights: [1, 0, 0, 0] } : weigh(part, p))
        }
    for (const t of keep) mesh.faces.push(t.map((i) => used.get(i)))
    console.log(part.name.padEnd(8), used.size, 'Punkte')
  })
  const N = mesh.points.length
  const near = Array.from({ length: N }, () => new Set())
  for (const [a, b, c] of mesh.faces) {
    near[a].add(b).add(c)
    near[b].add(a).add(c)
    near[c].add(a).add(b)
  }
  mesh.near = near.map((s) => [...s])
  console.log(N, 'Punkte,', mesh.faces.length, 'Dreiecke,', ((Date.now() - began) / 1000).toFixed(1), 's')

  const done = new Array(KEYS.length)
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(KEYS.length, Math.max(1, Math.min(10, availableParallelism() - 4))) }, () =>
      new Promise((resolve, reject) => {
        const w = new Worker(new URL(import.meta.url), { workerData: mesh, argv: process.argv.slice(2) })
        const go = () => (next < KEYS.length ? w.postMessage(next++) : (w.terminate(), resolve()))
        w.on('message', (r) => {
          done[r.k] = r
          go()
        })
        w.on('error', reject)
        go()
      }),
    ),
  )

  // ---------------------------------------------------------------- Datei schreiben
  const flat = mesh.points.flat()
  const lo = [0, 1, 2].map((i) => Math.min(...mesh.points.map((p) => p[i])))
  const hi = [0, 1, 2].map((i) => Math.max(...mesh.points.map((p) => p[i])))
  const span = Math.max(...hi.map((v, i) => v - lo[i]))
  const place = new Uint16Array(N * 4)
  const skin = new Uint8Array(N * 8)
  for (let i = 0; i < N; i++) {
    for (let a = 0; a < 3; a++) place[i * 4 + a] = Math.round(((flat[i * 3 + a] - lo[a]) / span) * 65535)
    place[i * 4 + 3] = parts[mesh.part[i]].material * 256 + mesh.part[i]
    const w = mesh.skin[i].weights.map((v) => Math.round(v * 255))
    w[0] += 255 - w.reduce((s, v) => s + v, 0)
    skin.set(mesh.skin[i].bones, i * 8)
    skin.set(w, i * 8 + 4)
  }
  const byte = (v) => Math.max(0, Math.min(255, Math.round(v)))
  // Dreiecke und Orte stehen als Unterschied zum vorigen da, Byte für Byte sortiert.
  const flatFaces = mesh.faces.flat()
  const T = flatFaces.length
  const index = new Uint8Array(T * 3)
  flatFaces.forEach((v, i) => {
    const step = v - (i >= 3 ? flatFaces[i - 3] : 0)
    const code = step < 0 ? -step * 2 - 1 : step * 2
    index[i] = code & 255
    index[T + i] = (code >> 8) & 255
    index[2 * T + i] = code >> 16
  })
  const spots = new Uint8Array(N * 8)
  for (let c = 0; c < 4; c++)
    for (let i = 0; i < N; i++) {
      const v = (place[i * 4 + c] - (i ? place[i * 4 - 4 + c] : 0)) & 65535
      spots[c * 2 * N + i] = v & 255
      spots[(c * 2 + 1) * N + i] = v >> 8
    }
  const bones = new Float32Array(BONES.flatMap((b) => [...bindBody[b].q, ...bindBody[b].p]))
  const target = (file) => (OUT ? `${OUT}/${file}` : new URL(`../src/body/${file}`, import.meta.url))
  const save = (file, head, parts) => {
    const json = Buffer.from(JSON.stringify(head))
    const start = Buffer.alloc(4)
    start.writeUInt32LE(json.length)
    const pad = Buffer.alloc((4 - ((4 + json.length) % 4)) % 4, 32)
    const raw = Buffer.concat([start, json, pad, ...parts.map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength))])
    const packed = gzipSync(raw, { level: 9 })
    writeFileSync(target(file), packed)
    return `${(packed.length / 1e6).toFixed(2)} MB`
  }
  // Netz und Haltungen gehören zusammen. Daran erkennt man, ob sie aus demselben Netz stammen.
  const build = createHash('sha1').update(index).update(spots).update(skin).digest('hex').slice(0, 10)
  if (CHOSEN && !OUT && existsSync(target('koerper.bin'))) {
    const old = gunzipSync(readFileSync(target('koerper.bin')))
    if (JSON.parse(old.subarray(4, 4 + old.readUInt32LE(0)).toString()).build !== build)
      throw new Error('Die Form des Körpers hat sich geändert: Bitte alle Übungen neu rechnen (npm run body).')
  }
  console.log('Netz:', save('koerper.bin', { build, points: N, triangles: mesh.faces.length, bones: BONES.length, lo, span, hems: HEMS }, [bones, index, spots, skin]))

  let from = 0
  for (const name of NAMES) {
    const ways = MOTIONS[name].keys
    const own = done.slice(from, from + ways.length)
    from += ways.length
    const sizes = own.map((d) => Float32Array.from(d.delta, Math.abs).sort())
    const reach = Math.min(0.14, Math.max(...sizes.map((s) => s[Math.floor(s.length * 0.9995)])))
    const shape = new Uint8Array(ways.length * N * 8)
    own.forEach((d, k) => {
      for (let i = 0; i < N; i++) {
        const o = (k * N + i) * 8
        for (let a = 0; a < 3; a++) shape[o + a] = byte((d.delta[i * 3 + a] / reach) * 127 + 128)
        shape[o + 3] = byte(d.light[i] * 63) * 4
        for (let a = 0; a < 3; a++) shape[o + 4 + a] = byte(d.normal[i * 3 + a] * 127 + 128)
      }
    })
    // Gegenüber der vorigen Haltung ablegen: Das packt sich viel kleiner.
    for (let k = ways.length - 1; k > 0; k--)
      for (let i = 0; i < N * 8; i++) shape[k * N * 8 + i] = (shape[k * N * 8 + i] - shape[(k - 1) * N * 8 + i]) & 255
    // Byte für Byte nach Art sortieren, aus demselben Grund
    const rows = ways.length * N
    const sorted = new Uint8Array(rows * 7)
    for (let c = 0; c < 7; c++) for (let i = 0; i < rows; i++) sorted[c * rows + i] = shape[i * 8 + c]
    const size = save(`haltung-${name}.bin`, { build, points: N, keys: ways, reach }, [sorted])
    console.log(`${name}: ${size} · größte Korrektur ${(reach * 1000).toFixed(0)} mm · tiefster Punkt (mm): ${own.map((d) => (d.low * 1000).toFixed(0)).join(' ')}`)
  }
  console.log('fertig nach', ((Date.now() - began) / 1000).toFixed(1), 's')
}
