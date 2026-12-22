// Der Körper als Formel: Jeder Muskel, jeder Finger und jedes Kleidungsstück ist eine einfache
// runde Form (Kegel mit runden Enden oder Ellipsoid), die an einem Knochen hängt. Alle Formen
// eines Teils fließen weich ineinander. `distance` sagt für jeden Punkt im Raum, wie weit er von
// der Oberfläche weg ist (innen negativ).
//
// Alle Maße stehen in der Grundstellung (aufrecht, Arme hängen), +x ist die linke Körperseite.

import { boneIndex, JOINT } from '../../src/body/rig.ts'

/** Kegel mit runden Enden von a nach b */
const cone = (bone, a, b, ra, rb, k = 0.02, extra = {}) => ({ kind: 0, bone, a, b, ra, rb, k, ...extra })
/** Ellipsoid, `tilt` in Grad um x, y, z */
const egg = (bone, c, r, k = 0.02, tilt = [0, 0, 0], extra = {}) => ({ kind: 1, bone, a: c, r, k, tilt, ...extra })
/** Ärmel oder Hosenbein: ein Kegel, der bei b gerade abgeschnitten und innen hohl ist */
const tube = (bone, a, b, ra, rb, k = 0.02) => ({ kind: 4, bone, a, b, ra, rb, k })
/** Nimmt etwas weg statt hinzu */
const cut = (prim) => ({ ...prim, minus: true })
/** Schneidet alles ab, was über die Ebene hinausgeht */
const plane = (bone, at, normal, k = 0.004) => ({ kind: 2, bone, a: at, n: normal, k })

const unit = (a, b) => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
  return [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l]
}

/** Spiegelt Formen der linken auf die rechte Seite */
const mirror = (list) =>
  list.map((p) => {
    const f = (v) => [-v[0], v[1], v[2]]
    return {
      ...p,
      bone: p.bone.replace(/L$/, 'R'),
      a: f(p.a),
      ...(p.b ? { b: f(p.b) } : {}),
      ...(p.n ? { n: f(p.n) } : {}),
      ...(p.tilt ? { tilt: [p.tilt[0], -p.tilt[1], -p.tilt[2]] } : {}),
    }
  })
const both = (list) => [...list, ...mirror(list)]

// ---------------------------------------------------------------- Kopf und Hals

const head = [
  egg('head', [0, 1.674, -0.012], [0.0725, 0.0875, 0.091], 0.02),
  egg('head', [0, 1.612, 0.02], [0.053, 0.074, 0.0615], 0.045),
  ...both([
    cone('head', [0.041, 1.602, 0.002], [0.008, 1.553, 0.06], 0.0165, 0.0155, 0.035),
    // Wangen, darüber eine flache Mulde: Schräg von vorn bekommt der Umriss dadurch eine Form.
    egg('head', [0.034, 1.626, 0.049], [0.022, 0.02, 0.024], 0.028),
    cut(egg('head', [0.041, 1.654, 0.099], [0.024, 0.0125, 0.026], 0.022)),
  ]),
  egg('head', [0, 1.555, 0.067], [0.015, 0.015, 0.014], 0.028),
  // Die Nase ist nur angedeutet: Von der Seite bleibt es ein Kopf, von vorn ist kein Gesicht zu erkennen.
  cone('head', [0, 1.652, 0.072], [0, 1.6215, 0.0825], 0.007, 0.0112, 0.028),
  ...both([egg('head', [0.0725, 1.634, -0.006], [0.0095, 0.0275, 0.0175], 0.006, [-10, 22, -6])]),
  cone('neck', [0, 1.425, -0.03], [0, 1.59, -0.02], 0.0565, 0.05, 0.03),
  ...both([cone('neck', [0.02, 1.52, -0.045], [0.08, 1.436, -0.032], 0.018, 0.022, 0.045)]),
  cone('chest', [0, 1.36, -0.01], [0, 1.41, -0.015], 0.075, 0.062, 0.04),
]

// Kurze Haare: eine Kappe, vorn am Haaransatz, an den Schläfen und im Nacken geschnitten
const hair = [
  egg('head', [0, 1.683, -0.017], [0.0782, 0.0905, 0.0965], 0.02),
  egg('head', [0.01, 1.737, 0.018], [0.056, 0.035, 0.068], 0.04, [2, 0, -8]),
  egg('head', [0, 1.65, -0.05], [0.0635, 0.066, 0.056], 0.03),
  cut(egg('head', [0.002, 1.618, 0.108], [0.068, 0.09, 0.082], 0.006)),
  ...both([cut(egg('head', [0.047, 1.667, 0.072], [0.024, 0.03, 0.042], 0.022, [0, 0, 24]))]),
  ...both([
    cut(egg('head', [0.08, 1.618, 0.038], [0.03, 0.054, 0.05], 0.006, [16, 0, 0])),
    cut(egg('head', [0.084, 1.608, -0.008], [0.03, 0.046, 0.03], 0.006)),
  ]),
  cut(egg('neck', [0, 1.52, -0.055], [0.1, 0.064, 0.08], 0.006, [14, 0, 0])),
]

// ---------------------------------------------------------------- Arme und Hände

const X = JOINT.armL[0]
const Z = JOINT.armL[2]
const [WX, WY, WZ] = JOINT.handL

const finger = (z, y0, lengths, r, spread) => {
  // Drei Glieder, jedes etwas weiter zur Handfläche (−x) gebeugt. Weiter beugen sie die Knochen der Finger.
  const out = []
  let p = [WX - 0.002, WY - y0, WZ + z]
  let bend = 3
  lengths.forEach((l, i) => {
    const a = (bend * Math.PI) / 180
    const next = [p[0] - Math.sin(a) * l, p[1] - Math.cos(a) * l, p[2] + spread * l]
    out.push(cone(i === 0 ? 'knuckleL' : 'fingerL', p, next, r - i * 0.0009, r - (i + 1) * 0.0009, i === 0 ? 0.0075 : 0.0055))
    p = next
    bend += 9
  })
  return out
}

const armL = [
  cone('armL', [X, 1.4, Z], [X, 1.15, Z], 0.047, 0.036, 0.02),
  egg('armL', [X, 1.28, Z], [0.041, 0.1, 0.044], 0.03),
  cone('foreL', [X, 1.12, Z], [X, WY + 0.01, WZ], 0.036, 0.0215, 0.03),
  egg('foreL', [X, 1.07, Z + 0.002], [0.037, 0.085, 0.036], 0.03),
  egg('handL', [WX - 0.002, WY - 0.045, WZ], [0.0165, 0.052, 0.0375], 0.022),
  ...finger(0.0235, 0.078, [0.034, 0.022, 0.017], 0.0112, 0.03),
  ...finger(0.0078, 0.081, [0.038, 0.024, 0.018], 0.0113, 0.008),
  ...finger(-0.0078, 0.078, [0.036, 0.022, 0.017], 0.011, -0.012),
  ...finger(-0.0225, 0.07, [0.028, 0.018, 0.015], 0.0102, -0.035),
  cone('handL', [WX - 0.004, WY - 0.02, WZ + 0.018], [WX - 0.012, WY - 0.06, WZ + 0.046], 0.0145, 0.0125, 0.014),
  cone('handL', [WX - 0.012, WY - 0.06, WZ + 0.046], [WX - 0.018, WY - 0.103, WZ + 0.059], 0.0125, 0.0098, 0.008),
]

const armR = mirror(armL)

// ---------------------------------------------------------------- Beine und Füße

const LX = JOINT.thighL[0]
const KY = JOINT.shinL[1]
const AY = JOINT.footL[1]

const legL = [
  cone('thighL', [LX, 0.8, 0.002], [LX, KY + 0.03, 0.002], 0.072, 0.05, 0.03),
  egg('thighL', [LX, 0.7, 0.01], [0.062, 0.15, 0.058], 0.04),
  egg('thighL', [LX, KY + 0.004, 0.004], [0.048, 0.047, 0.045], 0.03),
  egg('shinL', [LX, KY + 0.002, 0.026], [0.03, 0.036, 0.024], 0.03),
  cone('shinL', [LX, KY - 0.02, 0.0], [LX, AY + 0.02, -0.004], 0.046, 0.0285, 0.03),
  egg('shinL', [LX, KY - 0.115, -0.022], [0.046, 0.1, 0.042], 0.04),
  egg('footL', [LX, 0.036, -0.031], [0.031, 0.035, 0.034], 0.03),
  cone('footL', [LX, 0.074, 0.0], [LX - 0.004, 0.034, 0.1], 0.034, 0.021, 0.035),
  cone('footL', [LX + 0.004, 0.03, -0.02], [LX + 0.026, 0.02, 0.1], 0.026, 0.019, 0.03),
  cone('footL', [LX - 0.012, 0.024, 0.09], [LX - 0.014, 0.0175, 0.166], 0.0235, 0.0165, 0.025),
  cone('footL', [LX + 0.012, 0.022, 0.09], [LX + 0.014, 0.0155, 0.152], 0.022, 0.0145, 0.025),
  cone('footL', [LX + 0.03, 0.02, 0.08], [LX + 0.036, 0.0145, 0.126], 0.019, 0.013, 0.022),
  plane('footL', [LX, 0, 0], [0, -1, 0], 0.003),
]

// ---------------------------------------------------------------- Kleidung

// T-Shirt: ein Rohr um den Rumpf mit Ärmeln, unten und an den Ärmeln offen
const shirt = [
  egg('chest', [0, 1.305, -0.01], [0.166, 0.175, 0.121], 0.05),
  egg('chest', [0, 1.385, -0.022], [0.15, 0.09, 0.096], 0.05),
  ...both([
    egg('chest', [0.062, 1.33, 0.046], [0.09, 0.085, 0.05], 0.08, [0, 10, 0]),
    egg('chest', [0.105, 1.3, -0.058], [0.072, 0.13, 0.058], 0.05),
    cone('clavL', [0.045, 1.458, -0.026], [0.15, 1.438, -0.02], 0.042, 0.048, 0.045),
    // Im Nacken reicht der Stoff bis ans Bündchen
    cone('chest', [0.002, 1.457, -0.052], [0.05, 1.453, -0.046], 0.034, 0.037, 0.03),
    cone('armL', [X - 0.016, 1.409, Z], [X - 0.006, 1.36, Z], 0.0605, 0.0605, 0.05),
    tube('armL', [X - 0.008, 1.38, Z], [X + 0.006, 1.215, Z + 0.002], 0.0605, 0.062, 0.014),
  ]),
  cone('spine', [0, 1.21, -0.004], [0, 1.08, 0.0], 0.117, 0.121, 0.06),
  ...both([cone('spine', [0.064, 1.19, -0.004], [0.064, 1.05, 0.0], 0.092, 0.099, 0.06)]),
  egg('pelvis', [0, 0.95, -0.006], [0.198, 0.155, 0.139], 0.06),
  ...both([egg('pelvis', [0.077, 0.922, -0.055], [0.112, 0.115, 0.096], 0.05)]),
  // Saum
  { kind: 2, bone: 'hem', a: [0, 0.893, 0], n: [0, -1, 0], k: 0.001, hem: true },
]

// Bündchen am Hals
const collar = [{ kind: 3, bone: 'chest', a: [0, 1.4625, -0.0125], n: [0, 0.975, 0.222], r: [0.0685, 0.0074], k: 0.004 }]

// Shorts: weit geschnitten, bis kurz über das Knie
const shortsEnd = 0.655
const shorts = [
  egg('pelvis', [0, 0.975, -0.006], [0.168, 0.115, 0.121], 0.05),
  egg('pelvis', [0, 0.932, 0.0], [0.115, 0.064, 0.088], 0.045),
  ...both([egg('pelvis', [0.074, 0.925, -0.058], [0.09, 0.098, 0.083], 0.05)]),
  // Der Bund schneidet nur das Becken ab. Die Hosenbeine kommen danach, sonst träfe er sie beim Hohlkreuz.
  { kind: 2, bone: 'pelvis', a: [0, 1.02, 0], n: [0, 1, 0], k: 0.01 },
  ...both([
    egg('thighL', [0.086, 0.894, -0.03], [0.076, 0.074, 0.06], 0.045),
    cone('thighL', [LX, 0.9, 0.006], [LX + 0.006, 0.83, 0.006], 0.085, 0.087, 0.04),
    tube('thighL', [LX + 0.006, 0.85, 0.007], [LX + 0.008, shortsEnd, 0.009], 0.088, 0.084, 0.014),
  ]),
]

/**
 * Die Teile des Körpers. `cell` ist die Feinheit des Netzes in Metern. Hände und Füße brauchen ein
 * feineres Netz als Arme und Beine: `zones` behält nur, was über (from) oder unter (to) dieser Höhe
 * in den Achsen des Knochens liegt. Die Stücke überlappen sich ein wenig. Arme und Beine beginnen
 * erst kurz über dem Saum von Ärmel und Hose, darüber sieht sie niemand.
 */
const SLEEVE = { bone: 'armL', to: -0.15 }
const HOSE = { bone: 'thighL', to: -0.222 }
const right = (z) => ({ ...z, bone: z.bone.replace(/L$/, 'R') })
export const PARTS = [
  { name: 'head', material: 0, prims: head, cell: 0.0048 },
  { name: 'hair', material: 3, prims: hair, cell: 0.0052 },
  { name: 'armL', material: 0, prims: armL, cell: 0.0095, zones: [{ bone: 'handL', from: -0.012 }, SLEEVE] },
  { name: 'handL', material: 0, prims: armL, cell: 0.0051, zones: [{ bone: 'handL', to: 0.004 }] },
  { name: 'armR', material: 0, prims: armR, cell: 0.0095, zones: [{ bone: 'handR', from: -0.012 }, right(SLEEVE)] },
  { name: 'handR', material: 0, prims: armR, cell: 0.0051, zones: [{ bone: 'handR', to: 0.004 }] },
  { name: 'legL', material: 0, prims: legL, cell: 0.0104, zones: [{ bone: 'shinL', from: -0.375 }, HOSE] },
  { name: 'footL', material: 0, prims: legL, cell: 0.0064, zones: [{ bone: 'shinL', to: -0.36 }] },
  { name: 'legR', material: 0, prims: mirror(legL), cell: 0.0104, zones: [{ bone: 'shinR', from: -0.375 }, right(HOSE)] },
  { name: 'footR', material: 0, prims: mirror(legL), cell: 0.0064, zones: [{ bone: 'shinR', to: -0.36 }] },
  { name: 'shirt', material: 1, prims: shirt, cell: 0.0114, cloth: true },
  { name: 'collar', material: 1, prims: collar, cell: 0.0058, cloth: true },
  { name: 'shorts', material: 2, prims: shorts, cell: 0.0114, cloth: true },
]

/** Wo die Säume sitzen: Knochen, Ort, Richtung. Die Ansicht zeichnet dort eine Naht. */
export const HEMS = [...shirt, ...shorts]
  .filter((p) => p.kind === 4 || p.hem)
  .map((p) => ({ bone: p.bone, at: p.b ?? p.a, dir: p.n ?? unit(p.a, p.b), radius: p.rb ?? 1 }))

// ---------------------------------------------------------------- Rechnen

const rotation = ([x, y, z]) => {
  const r = Math.PI / 180
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(x * r), Math.sin(x * r), Math.cos(y * r), Math.sin(y * r), Math.cos(z * r), Math.sin(z * r)]
  // z · y · x, Zeile für Zeile
  return [
    cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx,
    sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx,
    -sy, cy * sx, cy * cx,
  ]
}

/** Macht aus der Liste eines Teils Zahlenreihen, mit denen sich schnell rechnen lässt. */
export function compile(prims) {
  return prims.map((p) => {
    const o = JOINT[p.bone]
    const local = (v) => [v[0] - o[0], v[1] - o[1], v[2] - o[2]]
    const n = p.n ? Math.hypot(...p.n) : 1
    return {
      kind: p.kind,
      bone: boneIndex[p.bone],
      minus: !!p.minus,
      k: p.k,
      a: local(p.a),
      b: p.b ? local(p.b) : null,
      ra: p.ra,
      rb: p.rb,
      r: p.r,
      n: p.n ? p.n.map((v) => v / n) : null,
      hem: !!p.hem,
      m: p.kind === 1 ? rotation(p.tilt ?? [0, 0, 0]) : null,
      dir: p.b ? unit(p.a, p.b) : null,
      // Welche Körperseite: 1 = links, -1 = rechts, 0 = Mitte
      side: p.bone.endsWith('L') ? 1 : p.bone.endsWith('R') ? -1 : 0,
    }
  })
}

/** Abstand eines Punktes (in den Achsen des Knochens) von einer Form */
function single(p, x, y, z) {
  if (p.kind === 4) {
    const e = (x - p.b[0]) * p.dir[0] + (y - p.b[1]) * p.dir[1] + (z - p.b[2]) * p.dir[2]
    return Math.max(cone0(p, x, y, z), e)
  }
  if (p.kind === 0) return cone0(p, x, y, z)
  if (p.kind === 1) {
    const dx = x - p.a[0], dy = y - p.a[1], dz = z - p.a[2]
    const m = p.m
    const u = m[0] * dx + m[3] * dy + m[6] * dz
    const v = m[1] * dx + m[4] * dy + m[7] * dz
    const w = m[2] * dx + m[5] * dy + m[8] * dz
    const k0 = Math.hypot(u / p.r[0], v / p.r[1], w / p.r[2])
    const k1 = Math.hypot(u / (p.r[0] * p.r[0]), v / (p.r[1] * p.r[1]), w / (p.r[2] * p.r[2]))
    return k1 < 1e-9 ? -Math.min(...p.r) : (k0 * (k0 - 1)) / k1
  }
  const dx = x - p.a[0], dy = y - p.a[1], dz = z - p.a[2]
  const h = dx * p.n[0] + dy * p.n[1] + dz * p.n[2]
  if (p.kind === 2) return h
  // Ring
  const flat = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - h * h))
  return Math.hypot(flat - p.r[0], h) - p.r[1]
}

/** So steil läuft das hohle Ende von Ärmel und Hosenbein nach innen */
const SLOPE = 1.3

/** Kegel mit runden Enden (nach Inigo Quilez) */
function cone0(p, x, y, z) {
  const ax = p.b[0] - p.a[0], ay = p.b[1] - p.a[1], az = p.b[2] - p.a[2]
  const l2 = ax * ax + ay * ay + az * az
  const rr = p.ra - p.rb
  const a2 = l2 - rr * rr
  const il2 = 1 / l2
  const px = x - p.a[0], py = y - p.a[1], pz = z - p.a[2]
  const yy = px * ax + py * ay + pz * az
  const zz = yy - l2
  const qx = px * l2 - ax * yy, qy = py * l2 - ay * yy, qz = pz * l2 - az * yy
  const x2 = qx * qx + qy * qy + qz * qz
  const y2 = yy * yy * l2
  const z2 = zz * zz * l2
  const k = Math.sign(rr) * rr * rr * x2
  if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - p.rb
  if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - p.ra
  return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - p.ra
}

const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * h * k * (1 / 6)
}
const smax = (a, b, k) => -smin(-a, -b, k)

/**
 * Säume: Das Netz entsteht mit gerade abgeschnittenen Enden. Punkte an der Kante rücken genau auf
 * die Kante, Punkte auf der Schnittfläche rücken nach innen, so ist das Ende hohl. Ärmel und
 * Hosenbeine hängen an einem Knochen, ihre Säume bewegen sich deshalb starr mit ihm.
 * Liefert Knochen, Ort und Richtung nach außen, beides in den Achsen des Knochens, sonst null.
 */
export function hemPoint(prims, f, p, cell) {
  for (const q of prims) {
    if (q.kind !== 4 && !q.hem) continue
    const o = q.bone * 12
    const d = [p[0] - f[o + 9], p[1] - f[o + 10], p[2] - f[o + 11]]
    const l = [0, 1, 2].map((i) => f[o + i] * d[0] + f[o + 3 + i] * d[1] + f[o + 6 + i] * d[2])
    const axis = q.kind === 4 ? q.dir : q.n
    const end = q.kind === 4 ? q.b : q.a
    const c = l.map((v, i) => v - end[i])
    const e = c[0] * axis[0] + c[1] * axis[1] + c[2] * axis[2]
    if (Math.abs(e) > cell * 0.8) continue
    const out = c.map((v, i) => v - e * axis[i])
    const n = Math.hypot(...out) || 1
    const dir = out.map((v) => v / n)
    if (q.kind === 4) {
      if (n > q.rb + cell) continue
      const rim = n > q.rb - cell * 0.75
      const r = rim ? q.rb : n
      return {
        bone: q.bone,
        at: end.map((v, i) => v + dir[i] * r - axis[i] * SLOPE * (q.rb - r)),
        out: rim ? dir : axis.map((v, i) => (v - dir[i] * SLOPE) / Math.hypot(1, SLOPE)),
      }
    }
    // Unterer Saum des Hemds: eben, die Kante folgt dem Schnitt
    const rest = prims.filter((v) => v !== q)
    const w = [...p]
    const back = (v) => [0, 1, 2].map((i) => f[o + i * 3] * v[0] + f[o + i * 3 + 1] * v[1] + f[o + i * 3 + 2] * v[2])
    const wn = back(axis)
    for (let i = 0; i < 3; i++) w[i] -= wn[i] * e
    let side = dir
    const gap = distance(rest, f, ...w)
    if (gap > cell) continue
    if (gap > -cell * 0.8)
      for (let round = 0; round < 6; round++) {
        const g = [0, 1, 2].map((i) => {
          const x = [...w], y = [...w]
          x[i] += 0.0007
          y[i] -= 0.0007
          return distance(rest, f, ...x) - distance(rest, f, ...y)
        })
        const gn = g[0] * wn[0] + g[1] * wn[1] + g[2] * wn[2]
        const flat = g.map((v, i) => v - gn * wn[i])
        const len = Math.hypot(...flat) || 1
        const s = distance(rest, f, ...w)
        for (let i = 0; i < 3; i++) w[i] -= (flat[i] / len) * s
        side = [0, 1, 2].map((i) => (f[o + i] * flat[0] + f[o + 3 + i] * flat[1] + f[o + 6 + i] * flat[2]) / len)
      }
    else side = axis
    const dw = [w[0] - f[o + 9], w[1] - f[o + 10], w[2] - f[o + 11]]
    return { bone: q.bone, at: [0, 1, 2].map((i) => f[o + i] * dw[0] + f[o + 3 + i] * dw[1] + f[o + 6 + i] * dw[2]), out: side }
  }
  return null
}

/** Lage der Knochen als Zahlenreihe: je Knochen 9 Drehwerte und 3 für den Ort */
export function frames(body, names) {
  const out = new Float64Array(names.length * 12)
  names.forEach((name, i) => {
    const { q, p } = body[name]
    const [x, y, z, w] = q
    out.set([
      1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
      2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
      2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y),
      p[0], p[1], p[2],
    ], i * 12)
  })
  return out
}

const each = new Float64Array(64)

/** Abstand eines Punktes im Raum von einem Teil in der Haltung `f`. `list` bekommt die Abstände der einzelnen Formen. */
export function distance(prims, f, x, y, z, list = each, side = 0) {
  let d = 1e9
  for (let i = 0; i < prims.length; i++) {
    const p = prims[i]
    // Ein Punkt am linken Hosenbein soll nicht am rechten kleben und umgekehrt.
    if (side * p.side < 0) {
      list[i] = 1e9
      continue
    }
    const o = p.bone * 12
    const dx = x - f[o + 9], dy = y - f[o + 10], dz = z - f[o + 11]
    const s = single(
      p,
      f[o] * dx + f[o + 3] * dy + f[o + 6] * dz,
      f[o + 1] * dx + f[o + 4] * dy + f[o + 7] * dz,
      f[o + 2] * dx + f[o + 5] * dy + f[o + 8] * dz,
    )
    list[i] = s
    if (p.kind === 2) d = smax(d, s, p.k)
    else if (p.minus) d = smax(d, -s, p.k)
    else d = d > 1e8 ? s : smin(d, s, p.k)
  }
  return d
}
