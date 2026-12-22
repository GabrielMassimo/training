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
  egg('head', [0, 1.673, -0.012], [0.0735, 0.0885, 0.0925], 0.02),
  egg('head', [0, 1.69, 0.028], [0.06, 0.055, 0.056], 0.035),
  egg('head', [0, 1.609, 0.026], [0.0545, 0.069, 0.0585], 0.035),
  ...both([
    cone('head', [0.0475, 1.604, 0.0], [0.013, 1.556, 0.064], 0.0175, 0.0155, 0.03),
    egg('head', [0.0375, 1.615, 0.05], [0.024, 0.026, 0.026], 0.03),
    cone('head', [0.014, 1.664, 0.077], [0.038, 1.665, 0.066], 0.008, 0.0075, 0.024),
  ]),
  egg('head', [0, 1.5535, 0.0705], [0.018, 0.0145, 0.0135], 0.022),
  cone('head', [0, 1.655, 0.0795], [0, 1.6215, 0.0945], 0.0062, 0.0078, 0.014),
  egg('head', [0, 1.6175, 0.097], [0.0088, 0.0078, 0.0088], 0.009),
  ...both([egg('head', [0.0092, 1.6145, 0.0895], [0.0068, 0.0058, 0.0082], 0.007)]),
  // Augenhöhlen, darin geschlossene Lider
  ...both([
    cut(egg('head', [0.03, 1.646, 0.0955], [0.0185, 0.0115, 0.0145], 0.018)),
    egg('head', [0.0305, 1.6435, 0.0675], [0.0145, 0.0112, 0.0142], 0.008),
  ]),
  // Lippen
  egg('head', [0, 1.5885, 0.0815], [0.0175, 0.0062, 0.0072], 0.008),
  egg('head', [0, 1.5795, 0.0803], [0.0145, 0.0066, 0.0078], 0.008),
  cut(cone('head', [-0.017, 1.5842, 0.0905], [0.017, 1.5842, 0.0905], 0.0022, 0.0022, 0.004)),
  ...both([
    egg('head', [0.0735, 1.638, -0.006], [0.0098, 0.0305, 0.0185], 0.007, [-10, 24, -6]),
    cut(egg('head', [0.0858, 1.64, 0.003], [0.0062, 0.018, 0.0098], 0.005, [-10, 24, -6])),
  ]),
  cone('neck', [0, 1.425, -0.032], [0, 1.59, -0.022], 0.0565, 0.0505, 0.022),
  ...both([
    cone('neck', [0.018, 1.45, 0.022], [0.052, 1.6, -0.02], 0.012, 0.014, 0.024),
    cone('neck', [0.024, 1.53, -0.05], [0.085, 1.436, -0.034], 0.018, 0.022, 0.035),
  ]),
  cone('chest', [0, 1.36, -0.01], [0, 1.41, -0.015], 0.075, 0.062, 0.04),
  ...both([cone('chest', [0.02, 1.437, 0.018], [0.13, 1.45, -0.006], 0.011, 0.01, 0.024)]),
]

// Kurze Haare: eine Kappe, vorn am Haaransatz, an den Schläfen und im Nacken geschnitten
const hair = [
  egg('head', [0, 1.6835, -0.0155], [0.0805, 0.0915, 0.0985], 0.02),
  egg('head', [0.006, 1.731, 0.022], [0.062, 0.041, 0.066], 0.035, [10, 0, -6]),
  egg('head', [0, 1.64, -0.05], [0.064, 0.066, 0.058], 0.03),
  // Gesicht frei: weicher Haaransatz über der Stirn
  cut(egg('head', [0, 1.628, 0.1], [0.0635, 0.083, 0.074], 0.014)),
  // Um die Ohren und an den Schläfen
  ...both([
    cut(egg('head', [0.08, 1.622, 0.036], [0.03, 0.052, 0.05], 0.014, [16, 0, 0])),
    cut(egg('head', [0.084, 1.612, -0.006], [0.03, 0.045, 0.03], 0.01)),
  ]),
  // Nacken
  cut(egg('neck', [0, 1.527, -0.055], [0.1, 0.056, 0.075], 0.012, [14, 0, 0])),
]

// ---------------------------------------------------------------- Arme und Hände

const X = JOINT.armL[0]
const Z = JOINT.armL[2]
const [WX, WY, WZ] = JOINT.handL

const finger = (bend0, bendStep) => (z, y0, lengths, r, spread) => {
  // Drei Glieder, jedes etwas weiter zur Handfläche (−x) gebeugt
  const out = []
  let p = [WX - 0.002, WY - y0, WZ + z]
  let bend = bend0
  lengths.forEach((l, i) => {
    const a = (bend * Math.PI) / 180
    const next = [p[0] - Math.sin(a) * l, p[1] - Math.cos(a) * l, p[2] + spread * l]
    out.push(cone('handL', p, next, r - i * 0.0009, r - (i + 1) * 0.0009, i === 0 ? 0.006 : 0.002))
    p = next
    bend += bendStep
  })
  return out
}

/** Ein Arm. `curl` legt fest, wie stark die Finger gebeugt sind. */
const makeArm = (curl) => [
  cone('armL', [X, 1.4, Z], [X, 1.17, Z], 0.047, 0.036, 0.02),
  egg('armL', [X - 0.002, 1.265, Z + 0.017], [0.031, 0.075, 0.03], 0.025),
  egg('armL', [X + 0.004, 1.285, Z - 0.019], [0.032, 0.085, 0.029], 0.025),
  egg('armL', [X, 1.135, Z - 0.012], [0.028, 0.026, 0.026], 0.02),
  cone('foreL', [X, 1.12, Z], [X, WY + 0.02, WZ], 0.0345, 0.0245, 0.022),
  egg('foreL', [X + 0.01, 1.075, Z + 0.006], [0.031, 0.075, 0.03], 0.025),
  egg('foreL', [X - 0.011, 1.07, Z + 0.002], [0.027, 0.08, 0.03], 0.025),
  cone('foreL', [X, WY + 0.05, WZ - 0.009], [X, WY + 0.004, WZ - 0.014], 0.018, 0.0165, 0.014),
  cone('foreL', [X, WY + 0.05, WZ + 0.008], [X, WY + 0.004, WZ + 0.0125], 0.018, 0.0165, 0.014),
  // Mittelhand
  ...[0.0275, 0.009, -0.0095, -0.0265].map((z, i) =>
    cone('handL', [WX, WY - 0.006, WZ + z * 0.5], [WX + 0.001, WY - [0.083, 0.086, 0.081, 0.073][i], WZ + z], 0.0145, 0.0118, 0.012),
  ),
  egg('handL', [WX - 0.009, WY - 0.036, WZ + 0.022], [0.0135, 0.03, 0.017], 0.014, [-28, 0, 0]),
  egg('handL', [WX - 0.008, WY - 0.045, WZ - 0.021], [0.0115, 0.032, 0.0125], 0.014),
  ...curl(0.0278, 0.083, [0.034, 0.022, 0.018], 0.0098, 0.07),
  ...curl(0.0092, 0.087, [0.038, 0.025, 0.019], 0.0101, 0.015),
  ...curl(-0.0095, 0.082, [0.035, 0.023, 0.018], 0.0096, -0.03),
  ...curl(-0.0268, 0.074, [0.027, 0.018, 0.0165], 0.0086, -0.09),
  // Daumen
  cone('handL', [WX - 0.004, WY - 0.02, WZ + 0.02], [WX - 0.013, WY - 0.058, WZ + 0.05], 0.0145, 0.0122, 0.012),
  cone('handL', [WX - 0.013, WY - 0.058, WZ + 0.05], [WX - 0.016, WY - 0.087, WZ + 0.0615], 0.0117, 0.0104, 0.003),
  cone('handL', [WX - 0.016, WY - 0.087, WZ + 0.0615], [WX - 0.021, WY - 0.111, WZ + 0.066], 0.0104, 0.0088, 0.002),
]

// Die linke Hand liegt flach an der Hüfte, die rechte umfasst das Knie.
const armL = makeArm(finger(3, 9))
const armR = mirror(makeArm(finger(14, 17)))

// ---------------------------------------------------------------- Beine und Füße

const LX = JOINT.thighL[0]
const KY = JOINT.shinL[1]
const AY = JOINT.footL[1]

const legL = [
  cone('thighL', [LX, 0.8, 0.002], [LX, KY + 0.03, 0.002], 0.072, 0.049, 0.03),
  egg('thighL', [LX + 0.01, 0.7, 0.022], [0.05, 0.14, 0.044], 0.04),
  egg('thighL', [LX - 0.034, 0.575, 0.024], [0.027, 0.055, 0.028], 0.026),
  egg('thighL', [LX + 0.03, 0.6, 0.022], [0.026, 0.065, 0.028], 0.026),
  egg('thighL', [LX, 0.67, -0.024], [0.049, 0.13, 0.036], 0.04),
  egg('shinL', [LX, KY + 0.006, 0.034], [0.026, 0.031, 0.021], 0.022),
  egg('thighL', [LX, KY + 0.004, 0.002], [0.047, 0.045, 0.043], 0.02),
  cone('shinL', [LX, KY - 0.02, 0.0], [LX, AY + 0.03, -0.004], 0.046, 0.029, 0.03),
  cone('shinL', [LX, KY - 0.06, 0.018], [LX, AY + 0.06, 0.008], 0.026, 0.019, 0.02),
  egg('shinL', [LX - 0.02, KY - 0.115, -0.03], [0.031, 0.088, 0.034], 0.03),
  egg('shinL', [LX + 0.02, KY - 0.105, -0.028], [0.029, 0.08, 0.032], 0.03),
  cone('shinL', [LX, KY - 0.22, -0.026], [LX, AY + 0.0, -0.034], 0.019, 0.0125, 0.024),
  egg('shinL', [LX - 0.026, AY + 0.008, 0.001], [0.0115, 0.015, 0.0145], 0.012),
  egg('shinL', [LX + 0.026, AY - 0.002, -0.006], [0.0115, 0.015, 0.0145], 0.012),
  // Fuß
  egg('footL', [LX, 0.035, -0.031], [0.031, 0.034, 0.034], 0.02),
  cone('footL', [LX, 0.075, 0.0], [LX - 0.006, 0.034, 0.1], 0.034, 0.02, 0.028),
  cone('footL', [LX + 0.004, 0.03, -0.02], [LX + 0.03, 0.0185, 0.1], 0.026, 0.0175, 0.022),
  cone('footL', [LX - 0.01, 0.055, 0.03], [LX - 0.021, 0.0225, 0.118], 0.022, 0.0215, 0.022),
  cone('footL', [LX - 0.02, 0.0215, 0.12], [LX + 0.034, 0.017, 0.098], 0.02, 0.0155, 0.018),
  ...[
    [-0.023, 0.128, -0.021, 0.176, 0.0148, 0.0132],
    [-0.0025, 0.13, 0.0005, 0.173, 0.0112, 0.0098],
    [0.0125, 0.124, 0.017, 0.162, 0.0104, 0.0091],
    [0.0255, 0.115, 0.0315, 0.149, 0.0098, 0.0086],
    [0.0375, 0.104, 0.044, 0.133, 0.0092, 0.0082],
  ].flatMap(([x0, z0, x1, z1, r0, r1]) => [
    cone('footL', [LX + x0, r0 + 0.003, z0], [LX + x1, r1 + 0.0005, z1], r0, r1, 0.005),
  ]),
  plane('footL', [LX, 0, 0], [0, -1, 0], 0.003),
]

// ---------------------------------------------------------------- Kleidung

// T-Shirt: ein Rohr um den Rumpf mit Ärmeln, unten und an den Ärmeln offen
const shirt = [
  egg('chest', [0, 1.305, -0.01], [0.166, 0.175, 0.121], 0.05),
  egg('chest', [0, 1.385, -0.022], [0.15, 0.09, 0.096], 0.05),
  ...both([
    egg('chest', [0.07, 1.33, 0.056], [0.085, 0.07, 0.05], 0.06, [0, 12, 0]),
    egg('chest', [0.105, 1.3, -0.058], [0.072, 0.13, 0.058], 0.05),
    cone('clavL', [0.045, 1.458, -0.026], [0.15, 1.438, -0.02], 0.042, 0.048, 0.045),
    // Im Nacken reicht der Stoff bis ans Bündchen
    cone('chest', [0.002, 1.457, -0.052], [0.05, 1.453, -0.046], 0.034, 0.037, 0.03),
    cone('armL', [X - 0.016, 1.409, Z], [X - 0.006, 1.36, Z], 0.0605, 0.0605, 0.05),
    tube('armL', [X - 0.008, 1.38, Z], [X + 0.006, 1.215, Z + 0.002], 0.0605, 0.062, 0.014),
  ]),
  cone('spine', [0, 1.21, -0.004], [0, 1.08, 0.0], 0.117, 0.121, 0.06),
  ...both([cone('spine', [0.064, 1.19, -0.004], [0.064, 1.05, 0.0], 0.092, 0.099, 0.06)]),
  egg('pelvis', [0, 0.95, -0.006], [0.194, 0.155, 0.139], 0.06),
  ...both([egg('pelvis', [0.074, 0.922, -0.055], [0.108, 0.115, 0.096], 0.05)]),
  // Saum
  { kind: 2, bone: 'pelvis', a: [0, 0.893, 0], n: [0, -1, 0], k: 0.001, hem: true },
]

// Bündchen am Hals
const collar = [{ kind: 3, bone: 'chest', a: [0, 1.4625, -0.0125], n: [0, 0.975, 0.222], r: [0.0685, 0.0074], k: 0.004 }]

// Shorts: weit geschnitten, bis kurz über das Knie
const shortsEnd = 0.655
const shorts = [
  egg('pelvis', [0, 0.975, -0.006], [0.168, 0.115, 0.121], 0.05),
  egg('pelvis', [0, 0.932, 0.0], [0.115, 0.064, 0.088], 0.045),
  ...both([
    egg('pelvis', [0.074, 0.925, -0.058], [0.09, 0.098, 0.083], 0.05),
    egg('thighL', [0.086, 0.892, -0.042], [0.078, 0.078, 0.07], 0.05),
    cone('thighL', [LX + 0.004, 0.9, 0.006], [LX + 0.006, 0.83, 0.006], 0.09, 0.087, 0.04),
    tube('thighL', [LX + 0.006, 0.85, 0.007], [LX + 0.008, shortsEnd, 0.009], 0.088, 0.084, 0.014),
  ]),
  { kind: 2, bone: 'pelvis', a: [0, 1.02, 0], n: [0, 1, 0], k: 0.01 },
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
  { name: 'head', material: 0, prims: head, cell: 0.0062 },
  { name: 'hair', material: 3, prims: hair, cell: 0.0092 },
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
