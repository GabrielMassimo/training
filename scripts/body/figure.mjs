// Die stehende Figur für die Statistik als Formel. Jeder Muskel ist eine eigene, meist spindelförmige
// Form (`strap`: ein Band durch einige Punkte mit einer Dicke je Punkt), dazu kommen Eiformen für
// Brustkorb, Becken und Kopf. Alle Formen fließen weich ineinander. Weil jede Form weiß, zu welchem
// Muskel sie gehört, weiß es danach auch jeder Punkt der Oberfläche.
//
// Maße in Metern, die Figur ist 1,80 m groß. y nach oben, z nach vorn, +x ist SEINE linke Seite.
// Gebaut wird genau spiegelgleich. Den lockeren Stand bekommt sie erst beim Laden (src/body/stand.ts).

const DEG = Math.PI / 180
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a) => mul(a, 1 / (Math.hypot(...a) || 1))

// ---------------------------------------------------------------- Grundformen

/** Weiche Kurve durch alle Punkte (Catmull-Rom), je Abschnitt `n` Stücke */
function smooth(points, n) {
  if (points.length < 3) return points
  const out = []
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b, c, d] = [points[i - 1] ?? points[i], points[i], points[i + 1], points[i + 2] ?? points[i + 1]]
    for (let k = 0; k < n; k++) {
      const t = k / n
      out.push(b.map((_, j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)))
    }
  }
  out.push(points[points.length - 1])
  return out
}

/**
 * Ein Band durch die Punkte [x, y, z, Dicke]. `flat` drückt es platt (0,5 = halb so dick), und zwar in
 * die Richtung `out`: ein fester Vektor oder eine Rechnung, die sie zu jedem Punkt liefert.
 */
const strap = (muscle, points, { k = 0.014, flat = 1, out = [0, 0, 1], cut = false, fine = 8, ...rest } = {}) => {
  const line = smooth(points, fine)
  const dirs = line.map((p) => unit(typeof out === 'function' ? out(p) : out))
  return { kind: 0, muscle, k, cut, flat, line, dirs, ...rest }
}
/** Eine Eiform, `tilt` in Grad um x, y, z */
const egg = (muscle, at, r, { k = 0.02, tilt = [0, 0, 0], cut = false, ...rest } = {}) => ({ kind: 1, muscle, k, cut, at, r, m: rotation(tilt), ...rest })
/** Schneidet alles ab, was über die Ebene hinausgeht */
const plane = (at, normal, k = 0.004) => ({ kind: 2, muscle: null, k, cut: false, at, n: unit(normal) })

function rotation([x, y, z]) {
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(x * DEG), Math.sin(x * DEG), Math.cos(y * DEG), Math.sin(y * DEG), Math.cos(z * DEG), Math.sin(z * DEG)]
  return [
    cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx,
    sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx,
    -sy, cy * sx, cy * cx,
  ]
}

const flipV = (v) => [-v[0], v[1], v[2]]
/** Spiegelt Formen der linken auf die rechte Seite */
const mirror = (list) =>
  list.map((p) => ({
    ...p,
    side: -1,
    ...(p.line ? { line: p.line.map(([x, y, z, r]) => [-x, y, z, r]), dirs: p.dirs.map(flipV) } : {}),
    ...(p.at ? { at: flipV(p.at) } : {}),
    ...(p.n ? { n: flipV(p.n) } : {}),
    // Gespiegelte Drehung: Vorzeichen überall dort, wo x genau einmal vorkommt
    ...(p.m ? { m: p.m.map((v, i) => (i === 1 || i === 2 || i === 3 || i === 6 ? -v : v)) } : {}),
  }))
const both = (list) => [...list.map((p) => ({ ...p, side: 1 })), ...mirror(list)]

// ---------------------------------------------------------------- Lage von Arm und Hand

/** Achsen eines Glieds, das von `from` in Richtung `dir` zeigt. `spin` dreht es um sich selbst. */
function limb(from, dir, spin = 0) {
  const y = mul(unit(dir), -1)
  const x0 = unit(add([1, 0, 0], mul(y, -y[0])))
  const z0 = cross(x0, y)
  const c = Math.cos(spin * DEG)
  const s = Math.sin(spin * DEG)
  const x = add(mul(x0, c), mul(z0, s))
  const z = add(mul(z0, c), mul(x0, -s))
  return { from, x, y, z }
}
const place = (f, [x, y, z]) => add(f.from, add(mul(f.x, x), add(mul(f.y, y), mul(f.z, z))))
const turned = (f, [x, y, z]) => add(mul(f.x, x), add(mul(f.y, y), mul(f.z, z)))
/** Setzt Formen, die in den Achsen eines Glieds stehen, an ihren Platz. */
const attach = (frame, list) =>
  list.map((p) => {
    const at = (v) => (typeof frame === 'function' ? frame(v[1]) : frame)
    if (p.kind === 0)
      return { ...p, line: p.line.map((v) => [...place(at(v), v), v[3]]), dirs: p.dirs.map((d, i) => turned(at(p.line[i]), d)) }
    const f = at(p.at)
    if (p.kind === 2) return { ...p, at: place(f, p.at), n: turned(f, p.n) }
    const cols = [0, 1, 2].map((j) => turned(f, [p.m[j], p.m[3 + j], p.m[6 + j]]))
    return { ...p, at: place(f, p.at), m: [0, 1, 2].flatMap((i) => cols.map((c) => c[i])) }
  })

export const SHOULDER = [0.184, 1.432, -0.018]
const UPPER = 0.302
const LOWER = 0.262
const upperDir = unit([0.262, -0.965, -0.03])
export const ELBOW = add(SHOULDER, mul(upperDir, UPPER))
const lowerDir = unit([0.17, -0.955, 0.2])
export const WRIST = add(ELBOW, mul(lowerDir, LOWER))
const upperArm = limb(SHOULDER, upperDir, 8)
/** Der Unterarm dreht sich zum Handgelenk hin mit der Hand ein: Die Handfläche zeigt zum Bein und etwas nach vorn. */
const lowerArm = (y) => limb(ELBOW, lowerDir, 14 + 44 * Math.min(1, Math.max(0, -y / LOWER)))
const palm = limb(WRIST, unit([0.1, -0.985, 0.13]), 58)

/** Nach außen vom Rumpf weg: Damit liegen die flachen Muskeln an ihm an. */
const offTrunk = ([x, , z]) => [x / 0.0256, 0, (z + 0.005) / 0.0121]

// ---------------------------------------------------------------- Rumpf

const trunk = [
  egg(null, [0, 1.322, -0.012], [0.143, 0.17, 0.1], { k: 0.05, tilt: [-5, 0, 0], deep: 0.004 }),
  egg(null, [0, 1.41, -0.028], [0.128, 0.068, 0.078], { k: 0.05 }),
  egg(null, [0, 1.13, 0.008], [0.113, 0.17, 0.082], { k: 0.07 }),
  egg(null, [0, 0.97, -0.006], [0.152, 0.105, 0.09], { k: 0.06 }),
  ...both([
    // Der Brustkorb ist eher ein runder Kasten als ein Ei.
    egg(null, [0.066, 1.315, -0.034], [0.086, 0.15, 0.07], { k: 0.05, tilt: [-6, 0, 0] }),
    egg(null, [0.062, 1.33, 0.024], [0.083, 0.1, 0.063], { k: 0.05, deep: 0.004 }),
    egg(null, [0.047, 1.16, 0.03], [0.07, 0.13, 0.055], { k: 0.05, deep: 0.004 }),
    egg(null, [0.047, 1.12, -0.022], [0.07, 0.13, 0.048], { k: 0.05 }),
    // Zwischen Brust, Schulter und Schlüsselbein bleibt keine Grube.
    egg(null, [0.142, 1.428, 0.002], [0.046, 0.044, 0.044], { k: 0.05, deep: 0.006 }),
    strap(null, [[0.05, 1.436, -0.032, 0.043], [0.16, 1.432, -0.024, 0.038]], { k: 0.045 }),

    // Bauch: vier Etagen je Seite, unten läuft er spitz zum Becken zu
    egg('abs', [0.033, 1.246, 0.0795], [0.033, 0.029, 0.017], { k: 0.016, tilt: [-6, 16, -8] }),
    egg('abs', [0.034, 1.192, 0.0805], [0.034, 0.028, 0.0165], { k: 0.016, tilt: [0, 14, -4] }),
    egg('abs', [0.033, 1.139, 0.0795], [0.033, 0.028, 0.0165], { k: 0.016, tilt: [2, 14, 0] }),
    strap('abs', [[0.032, 1.108, 0.0745, 0.02], [0.03, 1.05, 0.0705, 0.0255], [0.018, 0.96, 0.062, 0.016]], { k: 0.018, flat: 0.72 }),

    // Seitlicher Bauch, darüber die Zacken am Rippenbogen
    strap('obliques', [[0.117, 1.215, 0.03, 0.014], [0.11, 1.155, 0.026, 0.0205], [0.1085, 1.095, 0.022, 0.024], [0.1175, 1.04, 0.016, 0.0225]], { k: 0.035, flat: 0.72, out: offTrunk }),
    strap('obliques', [[0.108, 1.1, -0.012, 0.014], [0.108, 1.055, -0.022, 0.021], [0.112, 1.01, -0.03, 0.02]], { k: 0.03, flat: 0.7, out: offTrunk }),
    strap('obliques', [[0.094, 1.19, 0.062, 0.012], [0.096, 1.12, 0.06, 0.021], [0.098, 1.05, 0.052, 0.02], [0.08, 0.985, 0.05, 0.012]], { k: 0.034, flat: 0.7, out: offTrunk }),
    ...[[0.1355, 1.288, 0.029], [0.132, 1.254, 0.0365], [0.126, 1.22, 0.042]].map(([x, y, z], i) =>
      strap('obliques', [[x + 0.006, y + 0.018, z - 0.034, 0.008], [x, y, z, 0.0112 - i * 0.0006], [x - 0.021, y - 0.013, z + 0.024, 0.006]], { k: 0.022, flat: 0.8, out: offTrunk }),
    ),

    // Brust: Faserzüge, die vom Schlüsselbein und Brustbein zum Oberarm zusammenlaufen
    strap('chest', [[0.05, 1.446, 0.04, 0.014], [0.105, 1.428, 0.054, 0.022], [0.165, 1.394, 0.032, 0.02]], { k: 0.028, flat: 0.75, out: offTrunk }),
    strap('chest', [[0.024, 1.408, 0.062, 0.016], [0.085, 1.4, 0.076, 0.026], [0.163, 1.382, 0.038, 0.022]], { k: 0.028, flat: 0.75, out: offTrunk }),
    strap('chest', [[0.021, 1.364, 0.075, 0.018], [0.08, 1.36, 0.085, 0.029], [0.16, 1.37, 0.041, 0.022]], { k: 0.028, flat: 0.78, out: offTrunk }),
    strap('chest', [[0.024, 1.326, 0.08, 0.016], [0.078, 1.32, 0.086, 0.025], [0.128, 1.334, 0.064, 0.023], [0.16, 1.362, 0.038, 0.019]], { k: 0.024, flat: 0.8, out: offTrunk }),

    // Schlüsselbein und die Mulde darüber
    strap(null, [[0.017, 1.462, 0.034, 0.0095], [0.07, 1.47, 0.034, 0.0078], [0.125, 1.483, 0.004, 0.008], [0.168, 1.477, -0.022, 0.009]], { k: 0.018 }),
    egg(null, [0.074, 1.446, 0.012], [0.05, 0.03, 0.044], { k: 0.03 }),
    egg(null, [0.07, 1.499, 0.014], [0.028, 0.015, 0.018], { k: 0.026, cut: true }),

    // Trapez: Nacken, Mitte und das lange Dreieck nach unten
    strap('traps', [[0.022, 1.57, -0.044, 0.024], [0.05, 1.52, -0.046, 0.032], [0.1, 1.482, -0.042, 0.029], [0.162, 1.464, -0.034, 0.018]], { k: 0.032 }),
    strap('traps', [[0.016, 1.49, -0.08, 0.02], [0.07, 1.46, -0.083, 0.022], [0.142, 1.45, -0.064, 0.016]], { k: 0.03, flat: 0.8, out: offTrunk }),
    strap('traps', [[0.015, 1.43, -0.092, 0.019], [0.06, 1.432, -0.096, 0.021], [0.12, 1.442, -0.079, 0.014]], { k: 0.028, flat: 0.75, out: offTrunk }),
    strap('traps', [[0.008, 1.155, -0.07, 0.006], [0.014, 1.23, -0.087, 0.013], [0.028, 1.31, -0.098, 0.02], [0.048, 1.38, -0.101, 0.023], [0.078, 1.44, -0.093, 0.018]], { k: 0.028, flat: 0.65, out: offTrunk }),

    // Oberer Rücken: auf dem Schulterblatt und darunter
    strap('upperBack', [[0.075, 1.375, -0.099, 0.016], [0.115, 1.393, -0.091, 0.026], [0.165, 1.418, -0.056, 0.018]], { k: 0.022, flat: 0.75, out: offTrunk }),
    strap('upperBack', [[0.084, 1.332, -0.099, 0.015], [0.126, 1.352, -0.082, 0.024], [0.17, 1.392, -0.043, 0.017]], { k: 0.02, flat: 0.8, out: offTrunk }),
    egg('upperBack', [0.05, 1.385, -0.09], [0.034, 0.05, 0.016], { k: 0.026, tilt: [4, 22, -14] }),

    // Latissimus: der breite Fächer von der Achsel bis über das Becken
    strap('lats', [[0.166, 1.384, -0.03, 0.02], [0.16, 1.31, -0.034, 0.028], [0.139, 1.22, -0.036, 0.024], [0.105, 1.13, -0.042, 0.013]], { k: 0.034, flat: 0.75, out: offTrunk }),
    strap('lats', [[0.155, 1.36, -0.056, 0.019], [0.132, 1.285, -0.07, 0.028], [0.103, 1.19, -0.065, 0.023], [0.066, 1.09, -0.058, 0.011]], { k: 0.034, flat: 0.7, out: offTrunk }),
    strap('lats', [[0.12, 1.33, -0.083, 0.016], [0.092, 1.265, -0.088, 0.024], [0.066, 1.18, -0.075, 0.02], [0.04, 1.09, -0.062, 0.01]], { k: 0.034, flat: 0.65, out: offTrunk }),

    // Unterer Rücken: zwei Stränge neben der Wirbelsäule
    strap('lowerBack', [[0.022, 1.25, -0.082, 0.012], [0.029, 1.17, -0.064, 0.022], [0.033, 1.09, -0.054, 0.027], [0.03, 1.0, -0.069, 0.019]], { k: 0.026 }),
  ]),
  // Rinnen: Wirbelsäule, Brustbein, Mittellinie am Bauch
  strap(null, [[0, 1.47, -0.118, 0.003], [0, 1.39, -0.1285, 0.006], [0, 1.28, -0.1225, 0.007], [0, 1.15, -0.0985, 0.008], [0, 1.05, -0.093, 0.008], [0, 0.98, -0.1, 0.004]], { k: 0.026, cut: true }),
  // Der oberste Brustwirbel, dort sitzen beide Hälften des Trapez zusammen
  egg('traps', [0, 1.478, -0.082], [0.03, 0.05, 0.02], { k: 0.03 }),
  strap(null, [[0, 1.42, 0.078, 0.003], [0, 1.36, 0.1, 0.006], [0, 1.29, 0.107, 0.005]], { k: 0.024, cut: true }),
  strap(null, [[0, 1.27, 0.104, 0.003], [0, 1.18, 0.106, 0.004], [0, 1.1, 0.102, 0.003], [0, 1.05, 0.098, 0.001]], { k: 0.018, cut: true }),
  egg(null, [0, 1.1, 0.0955], [0.006, 0.0075, 0.008], { k: 0.008, cut: true }),
]

// ---------------------------------------------------------------- Hals und Kopf

const neck = [
  strap(null, [[0, 1.44, -0.037, 0.065], [0, 1.52, -0.029, 0.0535], [0, 1.59, -0.017, 0.0505]], { k: 0.035 }),
  ...both([
    strap(null, [[0.047, 1.592, -0.014, 0.011], [0.04, 1.545, 0.012, 0.0125], [0.025, 1.496, 0.028, 0.0105], [0.012, 1.466, 0.034, 0.0075]], { k: 0.022 }),
  ]),
  egg(null, [0, 1.525, 0.03], [0.012, 0.02, 0.011], { k: 0.025 }),
]

/** Der Kopf ist in eigenen Maßen entworfen und wird hier an seinen Platz gerückt. */
const S = 1
const at = ([x, y, z, r]) => [x * S, (y - 1.5375) * S + 1.548, z * S + 0.009, ...(r === undefined ? [] : [r * S])]
const big = (r) => r.map((v) => v * S)
const headEgg = (c, r, o) => egg(null, at(c), big(r), o)
const headStrap = (points, o) => strap(null, points.map(at), o)
const head = [
  headEgg([0, 1.674, -0.012], [0.0725, 0.0875, 0.091], { k: 0.02 }),
  headEgg([0, 1.612, 0.02], [0.053, 0.074, 0.0615], { k: 0.045 }),
  ...both([
    headStrap([[0.041, 1.602, 0.002, 0.0165], [0.0085, 1.555, 0.056, 0.0155]], { k: 0.035 }),
    headEgg([0.034, 1.626, 0.049], [0.022, 0.02, 0.024], { k: 0.028 }),
    headEgg([0.041, 1.654, 0.099], [0.024, 0.0125, 0.026], { k: 0.022, cut: true }),
  ]),
  headEgg([0, 1.556, 0.061], [0.015, 0.0145, 0.014], { k: 0.028 }),
  // Der Mund ist nicht zu sehen, nur die Form darunter.
  headEgg([0, 1.588, 0.058], [0.024, 0.02, 0.02], { k: 0.03 }),
  headStrap([[0, 1.652, 0.072, 0.007], [0, 1.6215, 0.0825, 0.0112]], { k: 0.028 }),
  ...both([headEgg([0.0725, 1.634, -0.006], [0.0095, 0.0275, 0.0175], { k: 0.006, tilt: [-10, 22, -6] })]),
]

const hair = [
  headEgg([0, 1.683, -0.017], [0.0782, 0.0905, 0.0965], { k: 0.02 }),
  headEgg([0, 1.742, 0.014], [0.057, 0.034, 0.066], { k: 0.04 }),
  headEgg([0, 1.65, -0.05], [0.0635, 0.066, 0.056], { k: 0.03 }),
  // Der Haaransatz: in der Mitte etwas tiefer, zu den Schläfen hin höher
  headEgg([0, 1.614, 0.108], [0.05, 0.086, 0.08], { k: 0.006, cut: true }),
  ...both([
    headEgg([0.033, 1.62, 0.1], [0.036, 0.094, 0.074], { k: 0.012, cut: true }),
    headEgg([0.047, 1.667, 0.072], [0.024, 0.03, 0.042], { k: 0.022, tilt: [0, 0, 24], cut: true }),
    headEgg([0.08, 1.618, 0.038], [0.03, 0.054, 0.05], { k: 0.006, tilt: [16, 0, 0], cut: true }),
    headEgg([0.084, 1.608, -0.008], [0.03, 0.046, 0.03], { k: 0.006, cut: true }),
  ]),
  headEgg([0, 1.52, -0.055], [0.1, 0.064, 0.08], { k: 0.006, tilt: [14, 0, 0], cut: true }),
]

// ---------------------------------------------------------------- Arm

const T = -UPPER
const upperArmForms = attach(upperArm, [
  strap(null, [[0, 0, 0, 0.04], [0, -0.12, 0, 0.0385], [0, -0.22, 0, 0.034], [0, T, 0, 0.031]], { k: 0.025, deep: 0.006 }),
  // Schulter: drei Köpfe, die an der Außenseite des Oberarms zusammenlaufen
  strap('frontDelt', [[-0.03, 0.036, 0.028, 0.015], [-0.004, 0.01, 0.034, 0.025], [0.014, -0.045, 0.026, 0.024], [0.023, -0.12, 0.01, 0.011]], { k: 0.022 }),
  strap('sideDelt', [[-0.002, 0.036, -0.004, 0.017], [0.02, 0.013, 0.0, 0.027], [0.031, -0.04, 0.0, 0.025], [0.026, -0.125, 0.002, 0.011]], { k: 0.022 }),
  strap('rearDelt', [[-0.05, 0.024, -0.043, 0.013], [-0.008, 0.01, -0.034, 0.023], [0.016, -0.042, -0.023, 0.023], [0.024, -0.115, -0.006, 0.011]], { k: 0.022 }),
  // Bizeps: zwei Köpfe, zur Ellenbeuge hin eine Sehne
  strap('biceps', [[0.006, -0.05, 0.014, 0.015], [0.008, -0.12, 0.0245, 0.025], [0.007, -0.18, 0.0275, 0.0265], [0.002, -0.24, 0.021, 0.017], [0.0, -0.298, 0.012, 0.009]], { k: 0.015 }),
  strap('biceps', [[-0.018, -0.055, 0.012, 0.014], [-0.013, -0.125, 0.0225, 0.0235], [-0.01, -0.18, 0.0255, 0.0245], [-0.004, -0.24, 0.019, 0.016]], { k: 0.018 }),
  // Der Muskel unter dem Bizeps, außen zu sehen
  strap('biceps', [[0.017, -0.15, 0.004, 0.014], [0.019, -0.215, 0.007, 0.0195], [0.013, -0.29, 0.01, 0.015]], { k: 0.018 }),
  // Trizeps: innen und hinten der lange, außen der kurze Kopf, darunter die flache Sehne
  strap('triceps', [[-0.018, -0.045, -0.016, 0.017], [-0.016, -0.12, -0.0275, 0.027], [-0.012, -0.185, -0.0255, 0.0235], [-0.004, -0.255, -0.018, 0.015]], { k: 0.018 }),
  strap('triceps', [[0.017, -0.06, -0.017, 0.014], [0.021, -0.12, -0.0245, 0.025], [0.016, -0.185, -0.0225, 0.0205], [0.005, -0.255, -0.018, 0.014]], { k: 0.017 }),
  egg(null, [0.0, T - 0.002, -0.019], [0.014, 0.022, 0.0145], { k: 0.02 }),
  egg(null, [-0.026, T + 0.002, -0.001], [0.0125, 0.017, 0.0135], { k: 0.022 }),
  egg(null, [0.023, T + 0.004, -0.001], [0.012, 0.018, 0.0135], { k: 0.022 }),
])

const lowerArmForms = attach(lowerArm, [
  strap(null, [[0, 0.01, 0, 0.033], [0, -0.05, 0, 0.0345], [0, -0.13, 0, 0.029], [0, -LOWER, 0, 0.0205]], { k: 0.024, deep: 0.008 }),
  strap('forearms', [[0.017, 0.075, 0.006, 0.0095], [0.0225, 0.015, 0.011, 0.0185], [0.0235, -0.05, 0.012, 0.0205], [0.018, -0.125, 0.01, 0.0145], [0.014, -0.22, 0.006, 0.0085]], { k: 0.02 }),
  strap('forearms', [[-0.02, 0.01, 0.0, 0.014], [-0.022, -0.05, 0.005, 0.0225], [-0.0165, -0.12, 0.009, 0.019], [-0.009, -0.215, 0.009, 0.0095]], { k: 0.02 }),
  strap('forearms', [[-0.006, -0.012, 0.008, 0.012], [-0.002, -0.06, 0.0145, 0.0195], [-0.001, -0.13, 0.013, 0.0165], [0.001, -0.225, 0.009, 0.0095]], { k: 0.02 }),
  strap('forearms', [[0.017, 0.004, -0.008, 0.012], [0.015, -0.06, -0.016, 0.0195], [0.009, -0.13, -0.0155, 0.0155], [0.005, -0.22, -0.009, 0.0095]], { k: 0.018 }),
  strap(null, [[-0.004, -0.02, -0.021, 0.011], [-0.011, -0.12, -0.015, 0.0115], [-0.016, -0.24, -0.007, 0.01]], { k: 0.018 }),
  egg(null, [0, -LOWER + 0.004, 0], [0.028, 0.03, 0.019], { k: 0.024 }),
])

/** Ein Finger aus drei Gliedern, leicht zur Handfläche gebeugt */
const finger = (x, y, lengths, r, spread, bends) => {
  const list = []
  let p = [x, y, 0.001]
  let bend = 0
  const points = [[...p, r]]
  lengths.forEach((l, i) => {
    bend += bends[i]
    const a = bend * DEG
    p = [p[0] + spread * l, p[1] - Math.cos(a) * l, p[2] + Math.sin(a) * l]
    points.push([...p, r - (i + 1) * 0.0009])
  })
  list.push(strap(null, points, { k: 0.0055, fine: 3 }))
  return list
}
const hand = attach(palm, [
  strap(null, [[0.013, -0.012, 0, 0.0145], [0.0285, -0.088, 0, 0.0115]], { k: 0.012 }),
  strap(null, [[0.004, -0.012, -0.001, 0.0145], [0.0085, -0.092, -0.001, 0.0118]], { k: 0.01 }),
  strap(null, [[-0.005, -0.012, -0.001, 0.014], [-0.0115, -0.088, -0.001, 0.0113]], { k: 0.01 }),
  strap(null, [[-0.014, -0.014, 0, 0.0135], [-0.03, -0.079, 0.002, 0.0102]], { k: 0.01 }),
  egg(null, [0.021, -0.036, 0.0085], [0.0155, 0.029, 0.0125], { k: 0.014, tilt: [0, 0, 18] }),
  egg(null, [-0.02, -0.043, 0.007], [0.0115, 0.028, 0.0105], { k: 0.014, tilt: [0, 0, -10] }),
  ...finger(0.0285, -0.09, [0.041, 0.0245, 0.0195], 0.0094, 0.1, [8, 12, 10]),
  ...finger(0.0085, -0.094, [0.045, 0.028, 0.021], 0.0096, 0.02, [12, 17, 13]),
  ...finger(-0.0115, -0.09, [0.042, 0.026, 0.0205], 0.0092, -0.045, [16, 22, 15]),
  ...finger(-0.0302, -0.081, [0.033, 0.0195, 0.0175], 0.0081, -0.12, [18, 24, 16]),
  strap(null, [[0.02, -0.02, 0.007, 0.0135], [0.0435, -0.056, 0.02, 0.0118]], { k: 0.012 }),
  strap(null, [[0.0435, -0.056, 0.02, 0.0112], [0.0535, -0.09, 0.0275, 0.0098], [0.057, -0.118, 0.0315, 0.0076]], { k: 0.006 }),
])

// ---------------------------------------------------------------- Bein und Fuß

const HIP = [0.092, 0.925, 0]
export const KNEE = [0.106, 0.495, 0.008]
export const ANKLE = [0.112, 0.086, -0.028]

/** Der Oberschenkel. Die Hose nimmt dieselben Formen, nur etwas dicker. */
const thigh = (more = 0, k = 0) => [
  strap(null, [[...HIP, 0.072 + more], [0.102, 0.7, 0.002, 0.063 + more], [KNEE[0], 0.56, 0.004, 0.043 + more], [...KNEE, 0.041 + more]], { k: 0.026 + k }),
  // Vorn: der gerade Muskel in der Mitte, außen und innen je einer, innen endet er als Tropfen über dem Knie
  strap('quads', [[0.105, 0.94, 0.03, 0.018 + more], [0.107, 0.83, 0.043, 0.036 + more], [0.111, 0.71, 0.047, 0.036 + more], [0.11, 0.6, 0.037, 0.025 + more], [0.107, 0.54, 0.032, 0.013 + more]], { k: 0.018 + k }),
  strap('quads', [[0.144, 0.87, 0.002, 0.026 + more], [0.154, 0.76, 0.012, 0.039 + more], [0.148, 0.65, 0.019, 0.036 + more], [0.133, 0.565, 0.022, 0.022 + more], [0.12, 0.52, 0.022, 0.01 + more]], { k: 0.018 + k }),
  strap('quads', [[0.08, 0.77, 0.036, 0.02 + more], [0.071, 0.67, 0.032, 0.029 + more], [0.066, 0.59, 0.028, 0.03 + more], [0.074, 0.535, 0.028, 0.019 + more], [0.09, 0.508, 0.03, 0.011 + more]], { k: 0.02 + k }),
  // Innen
  strap('adductors', [[0.038, 0.88, 0.014, 0.026 + more], [0.045, 0.79, 0.008, 0.037 + more], [0.058, 0.68, -0.002, 0.032 + more], [0.065, 0.58, -0.01, 0.022 + more]], { k: 0.026 + k }),
  // Hinten: zwei Stränge, die oberhalb der Kniekehle auseinandergehen
  strap('hamstrings', [[0.1, 0.87, -0.036, 0.028 + more], [0.119, 0.76, -0.041, 0.0355 + more], [0.129, 0.65, -0.039, 0.0295 + more], [0.136, 0.55, -0.029, 0.0155 + more], [0.139, 0.485, -0.018, 0.0085 + more]], { k: 0.022 + k }),
  strap('hamstrings', [[0.08, 0.87, -0.038, 0.028 + more], [0.082, 0.76, -0.044, 0.0355 + more], [0.079, 0.65, -0.042, 0.0285 + more], [0.073, 0.55, -0.032, 0.0155 + more], [0.071, 0.485, -0.02, 0.0095 + more]], { k: 0.022 + k }),
]
const leg = [
  ...thigh(),
  // Knie
  egg(null, [KNEE[0], 0.498, 0.002], [0.0465, 0.044, 0.041], { k: 0.03 }),
  egg(null, [KNEE[0] + 0.001, 0.505, 0.041], [0.0215, 0.0265, 0.0145], { k: 0.014 }),
  strap(null, [[KNEE[0] + 0.001, 0.482, 0.042, 0.0095], [0.109, 0.445, 0.032, 0.012]], { k: 0.02 }),
  strap(null, [[0.106, 0.5, -0.056, 0.01], [0.106, 0.46, -0.053, 0.011]], { k: 0.035, cut: true }),
  // Unterschenkel
  strap(null, [[0.107, 0.47, 0.0, 0.042], [0.109, 0.35, -0.007, 0.038], [0.111, 0.2, -0.018, 0.029], [...ANKLE, 0.0285]], { k: 0.022 }),
  strap(null, [[0.124, 0.455, 0.014, 0.016], [0.125, 0.36, 0.01, 0.022], [0.118, 0.25, 0.0, 0.0175], [0.108, 0.13, -0.008, 0.012]], { k: 0.022 }),
  strap(null, [[0.102, 0.445, 0.024, 0.012], [0.102, 0.3, 0.01, 0.0135], [0.102, 0.13, -0.01, 0.0125]], { k: 0.018 }),
  strap('calves', [[0.082, 0.485, -0.024, 0.014], [0.076, 0.42, -0.033, 0.0305], [0.0765, 0.36, -0.037, 0.034], [0.086, 0.295, -0.038, 0.024], [0.103, 0.215, -0.043, 0.0105]], { k: 0.026 }),
  strap('calves', [[0.129, 0.485, -0.023, 0.014], [0.137, 0.425, -0.032, 0.0285], [0.137, 0.375, -0.036, 0.0305], [0.131, 0.315, -0.038, 0.021], [0.116, 0.235, -0.044, 0.0095]], { k: 0.026 }),
  strap('calves', [[0.082, 0.34, -0.018, 0.019], [0.09, 0.25, -0.024, 0.0175], [0.102, 0.17, -0.032, 0.0115]], { k: 0.02 }),
  strap('calves', [[0.14, 0.36, -0.016, 0.019], [0.132, 0.26, -0.024, 0.0175], [0.12, 0.17, -0.032, 0.0115]], { k: 0.02 }),
  strap(null, [[0.109, 0.27, -0.043, 0.008], [0.111, 0.19, -0.0495, 0.0105], [0.112, 0.12, -0.0585, 0.0098], [0.112, 0.055, -0.066, 0.014]], { k: 0.024 }),
  egg(null, [0.086, 0.094, -0.022], [0.0125, 0.017, 0.0145], { k: 0.018 }),
  egg(null, [0.138, 0.081, -0.032], [0.0115, 0.018, 0.0135], { k: 0.018 }),
]

const foot = attach({ from: [ANKLE[0], 0, ANKLE[2]], ...((a) => ({ x: [Math.cos(a), 0, -Math.sin(a)], y: [0, 1, 0], z: [Math.sin(a), 0, Math.cos(a)] }))(14 * DEG) }, [
  egg(null, [0, 0.036, -0.03], [0.0305, 0.036, 0.034], { k: 0.028 }),
  strap(null, [[0.0, 0.082, 0.008, 0.033], [-0.003, 0.057, 0.062, 0.028], [-0.006, 0.032, 0.128, 0.02]], { k: 0.035 }),
  strap(null, [[0.006, 0.026, -0.02, 0.025], [0.022, 0.025, 0.06, 0.0235], [0.03, 0.021, 0.112, 0.0185]], { k: 0.028 }),
  strap(null, [[-0.012, 0.03, -0.01, 0.02], [-0.022, 0.033, 0.06, 0.0185], [-0.0225, 0.022, 0.13, 0.0205]], { k: 0.024 }),
  strap(null, [[-0.022, 0.0195, 0.135, 0.0165], [-0.0195, 0.016, 0.19, 0.014]], { k: 0.012 }),
  strap(null, [[0.0, 0.019, 0.128, 0.0145], [0.0025, 0.0145, 0.165, 0.0112], [0.0035, 0.0115, 0.19, 0.0098]], { k: 0.01 }),
  strap(null, [[0.0145, 0.0185, 0.124, 0.014], [0.0175, 0.014, 0.158, 0.0108], [0.019, 0.011, 0.181, 0.0092]], { k: 0.009 }),
  strap(null, [[0.027, 0.0175, 0.118, 0.0135], [0.0308, 0.0132, 0.148, 0.0103], [0.0325, 0.0105, 0.169, 0.0088]], { k: 0.009 }),
  strap(null, [[0.0375, 0.0165, 0.108, 0.0125], [0.0418, 0.0125, 0.135, 0.0098], [0.0432, 0.0102, 0.152, 0.0084]], { k: 0.009 }),
  plane([0, 0, 0], [0, -1, 0], 0.003),
])

// ---------------------------------------------------------------- Hose

/** Kurze Hose: oben ein Bund auf der Hüfte, unten endet sie in der Mitte des Oberschenkels. */
export const WAIST = 1.018
export const HEM = 0.735
const shorts = [
  egg(null, [0, 0.985, -0.002], [0.144, 0.13, 0.094], { k: 0.05 }),
  egg(null, [0, 0.93, 0.012], [0.09, 0.07, 0.08], { k: 0.04 }),
  ...both([
    egg(null, [0.078, 0.92, -0.034], [0.09, 0.098, 0.08], { k: 0.03, tilt: [8, 0, 10] }),
    egg('glutes', [0.077, 0.914, -0.052], [0.083, 0.08, 0.077], { k: 0.03, tilt: [0, 0, 14] }),
    egg('abductors', [0.126, 0.902, -0.002], [0.038, 0.078, 0.052], { k: 0.035 }),
    // Der Bund liegt überall außen: über den Strängen am unteren Rücken, an der Seite und über dem Kreuzbein.
    strap(null, [[0.031, 1.05, -0.059, 0.032], [0.03, 0.985, -0.068, 0.029]], { k: 0.02 }),
    strap(null, [[0.115, 1.05, -0.016, 0.0275], [0.123, 0.985, -0.016, 0.028]], { k: 0.022 }),
    egg(null, [0.012, 0.95, -0.068], [0.045, 0.05, 0.03], { k: 0.02 }),
  ]),
  plane([0, WAIST, 0], [0, 1, 0.12], 0.004),
  ...both([
    ...thigh(0.0075, 0.02).map((f) => ({ ...f, muscle: null })),
    // Nach unten wird der Stoff weiter und steht etwas ab.
    strap(null, [[0.1, 0.87, 0.0, 0.073], [0.106, 0.79, 0.001, 0.085], [0.109, 0.7, 0.002, 0.0935]], { k: 0.026 }),
  ]),
  // Zwischen den Beinen ist der Stoff geteilt, sonst sähe die Hose aus wie ein Rock.
  egg(null, [0, 0.722, 0], [0.0135, 0.092, 0.2], { k: 0.012, cut: true }),
  plane([0, HEM, 0], [0, -1, 0], 0.004),
]

/** Was unter dem Stoff liegt, bestimmt nur noch die Farbe auf der Hose. */
const underShorts = both([
  strap('quads', [[0.105, 0.93, 0.05, 0.02], [0.115, 0.83, 0.07, 0.045], [0.12, 0.72, 0.07, 0.05]], {}),
  strap('quads', [[0.15, 0.86, 0.012, 0.03], [0.165, 0.79, 0.012, 0.045], [0.17, 0.71, 0.012, 0.05]], {}),
  strap('hamstrings', [[0.1, 0.83, -0.065, 0.035], [0.105, 0.72, -0.07, 0.05]], {}),
  strap('adductors', [[0.03, 0.88, 0.02, 0.02], [0.03, 0.8, 0.01, 0.035], [0.035, 0.72, 0.0, 0.04]], {}),
])

/** Schmale Linien, die der Stift an festen Stellen zieht, stehen in scripts/body/strokes.mjs. */
export const PARTS = [
  { name: 'haut', id: 1, forms: [...trunk, ...neck, ...head, ...both(upperArmForms), ...both(lowerArmForms), ...both(hand), ...both(leg), ...both(foot)] },
  { name: 'haare', id: 2, forms: hair },
  { name: 'hose', id: 3, forms: shorts, paint: [...shorts.filter((f) => f.muscle), ...underShorts] },
]

/** Wo die Hand und der Fuß beginnen: Dort wird das Netz feiner. */
export const ZONES = {
  hand: { at: WRIST, dir: unit([0.1, -0.985, 0.13]) },
  foot: { below: 0.11 },
  head: { above: 1.56 },
}

// ---------------------------------------------------------------- Rechnen

/** Macht aus Formen Zahlenreihen, mit denen sich schnell rechnen lässt. */
export function compile(forms) {
  return forms.map((p) => {
    if (p.kind !== 0) return { ...p, side: p.side ?? 0 }
    const n = p.line.length - 1
    const s = new Float64Array(n * 15)
    for (let i = 0; i < n; i++) {
      const [a, b, c, d] = [p.line[i], p.line[i + 1], p.dirs[i], p.dirs[i + 1]]
      const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
      s.set([a[0], a[1], a[2], ab[0], ab[1], ab[2], 1 / (dot(ab, ab) || 1), a[3], b[3] - a[3], c[0], c[1], c[2], d[0] - c[0], d[1] - c[1], d[2] - c[2]], i * 15)
    }
    return { ...p, s, n, side: p.side ?? 0 }
  })
}

/** Abstand eines Punktes von einer Form, innen negativ */
export function single(p, x, y, z) {
  if (p.kind === 0) {
    const { s, n, flat } = p
    let best = 1e9
    for (let i = 0; i < n; i++) {
      const o = i * 15
      const px = x - s[o], py = y - s[o + 1], pz = z - s[o + 2]
      let t = (px * s[o + 3] + py * s[o + 4] + pz * s[o + 5]) * s[o + 6]
      t = t < 0 ? 0 : t > 1 ? 1 : t
      let vx = px - s[o + 3] * t, vy = py - s[o + 4] * t, vz = pz - s[o + 5] * t
      const r = s[o + 7] + s[o + 8] * t
      let d
      if (flat === 1) d = Math.sqrt(vx * vx + vy * vy + vz * vz) - r
      else {
        // Platt gedrückt: Der Raum wird in dieser Richtung gestreckt, der Abstand danach zurückgerechnet.
        const nx = s[o + 9] + s[o + 12] * t, ny = s[o + 10] + s[o + 13] * t, nz = s[o + 11] + s[o + 14] * t
        const e = 1 / flat - 1
        const h = (vx * nx + vy * ny + vz * nz) * e
        vx += nx * h
        vy += ny * h
        vz += nz * h
        const l = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1e-9
        const g = ((vx * nx + vy * ny + vz * nz) / l) * e
        const steep = Math.sqrt(1 + 2 * g * ((vx * nx + vy * ny + vz * nz) / l) + g * g)
        d = (l - r) / steep
      }
      if (d < best) best = d
    }
    return best
  }
  const dx = x - p.at[0], dy = y - p.at[1], dz = z - p.at[2]
  if (p.kind === 2) return dx * p.n[0] + dy * p.n[1] + dz * p.n[2]
  const { m, r } = p
  const u = m[0] * dx + m[3] * dy + m[6] * dz
  const v = m[1] * dx + m[4] * dy + m[7] * dz
  const w = m[2] * dx + m[5] * dy + m[8] * dz
  const k0 = Math.hypot(u / r[0], v / r[1], w / r[2])
  const k1 = Math.hypot(u / (r[0] * r[0]), v / (r[1] * r[1]), w / (r[2] * r[2]))
  return k1 < 1e-9 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1
}

const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * h * k * (1 / 6)
}
const smax = (a, b, k) => -smin(-a, -b, k)

/** Abstand eines Punktes von allen Formen zusammen */
export function distance(forms, x, y, z) {
  let d = 1e9
  for (let i = 0; i < forms.length; i++) {
    const p = forms[i]
    const s = single(p, x, y, z)
    if (p.kind === 2) d = smax(d, s, p.k)
    else if (p.cut) d = smax(d, -s, p.k)
    else d = d > 1e8 ? s : smin(d, s, p.k)
  }
  return d
}

/** Die Formen, die in einem Umkreis überhaupt eine Rolle spielen. Das spart fast die ganze Rechnung. */
export function near(forms, x, y, z, radius) {
  const d = Math.abs(distance(forms, x, y, z))
  return forms.filter((p) => p.kind === 2 || Math.abs(single(p, x, y, z)) < d + 2.6 * radius + p.k * 2 || (!p.cut && single(p, x, y, z) < 0))
}
