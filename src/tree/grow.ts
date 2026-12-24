// Lässt den Baum nach dem Bauplan (src/tree/plan.ts) wachsen und liefert seine Form: Holz, Blätter,
// Polster unter den Blättern und Blüten. Alles rechnet allein aus seiner Größe (Zahl der Triebe, auch
// angebrochene: 2,5 = der dritte ist halb ausgewachsen) und der Zahl der Blüten. Gleiche Zahlen geben immer den
// gleichen Baum. Beim Wachsen kommen Triebe dazu, alles Vorhandene wird nur etwas länger und dicker.
//
// Maße: Die Schale ist beim alten Baum 1 breit. 0,0,0 ist die Mitte auf dem Brett, y zeigt nach oben,
// z zum Betrachter.

import { add, clamp01, cross, lerp, mul, sub, unit, type Vec } from '../body/math.ts'
import { BLOSSOMS, budsAfter, openOf, swellOf } from './blossoms.ts'
import { foliageOf, growLeaves, type Tuft } from './leaves.ts'
import { dice, LIMBS, MOST_BLOSSOMS, MOST_SHOOTS, SHOOTS } from './plan.ts'
import { SOIL } from './pot.ts'
import { placeOf, TWIGS } from './twigs.ts'
import { curveAt, flat, growLimbs, growStumps, growTrunk, Mesh, pointOn, smooth, twigThick, UP, type Curve, type Stand } from './wood.ts'

/** Alles, was für einen Stand auf die Grafikeinheit kommt. `…Spot` ändert sich beim Wachsen, der Rest nicht. */
export interface Form {
  /** Punkte des Holzes (3) */
  woodSpot: Float32Array
  /** Senkrechte (3) und ob das Stück gerade erst wächst: 0 = nein, 64 = neuer Ast, 127 = Stiel einer neuen Blüte */
  woodNormal: Int8Array
  /** Weg entlang der Faser im Verhältnis zur Höhe des Baums, halbe Dicke, Lage ringsum (0 bis 1), frei */
  woodSkin: Float32Array
  /** Totes Holz (ab der Hälfte, darüber: wie weit vom Rand), Höhlung (genauso), wie tief es in einer Furche liegt, frei */
  woodLook: Uint8Array
  woodIndex: Uint32Array
  /** Je Blatt: Ansatz (3) und Länge */
  leafSpot: Float32Array
  /** Je Blatt: Richtung (3) und wie weit es sich biegt; Oberseite (3) und Zufall; Lage in der Wolke (3) und Reihenfolge beim Entfalten */
  leafTurn: Int8Array
  /** Je Blatt: wie frisch es ist, wie weit oben es liegt, Breite, Zufall */
  leafLook: Uint8Array
  /** Je Polster: Mitte (3) und Halbmesser */
  padSpot: Float32Array
  /** Je Polster: wie die Wolke dort gewölbt ist (3) und wie weit oben es liegt */
  padTurn: Int8Array
  /** Je Blüte: Mitte (3) und Halbmesser */
  bloomSpot: Float32Array
  /** Je Blüte: Blickrichtung (3) und Zufall, davon hängt ihre Drehung ab */
  bloomTurn: Int8Array
  /** Je Blüte: wie weit offen, jetzt und vor dem Wachsen, dann zweimal frei. Hinter den Blüten stehen die Knospen. */
  bloomOpen: Uint8Array
}

/** Wie weit er ist: Triebe (auch angebrochene) und Blüten */
export interface Size {
  shoots: number
  blooms: number
}

export interface Tree extends Size {
  /** So viele Triebe hatte er vor dem Wachsen. */
  shootsBefore: number
  form: Form
  /** Derselbe Baum vor dem Wachsen: gleich viele Teile, das Neue hat noch keine Größe. */
  before: Pick<Form, 'woodSpot' | 'leafSpot' | 'padSpot' | 'bloomSpot'> | null
  /** Wo der neueste Trieb sitzt und von welcher Seite man ihn sieht. Je kürzer diese Richtung, desto freier steht er. */
  newest: Vec
  newestSide: Vec
  /** Dasselbe für die neueste Blüte */
  bloom: Vec | null
  bloomSide: Vec
  /** Wie hoch er reicht, jetzt und vor dem Wachsen. Danach richtet sich die Kamera. */
  top: number
  topBefore: number
}

/** Nach 365 Trainings wachsen Stamm und Höhe nur noch langsam, sonst passte der Baum nicht mehr in seine Schale. */
const ripe = (n: number) => (n <= 365 ? n : 365 + (n - 365) * 0.22)
/** Alter des Baums, 0 bis etwa 1 bei einem Jahr mit einem Training am Tag. Am Anfang geht es schnell. */
const age = (n: number) => Math.log1p(1.3 * ripe(n)) / Math.log1p(1.3 * 365)

/** Halbe Dicke des Stamms am Fuß */
export const thickOf = (n: number) => 0.0052 * (ripe(n) + 0.5) ** 0.52
/** Höhe des Stamms */
export const heightOf = (n: number) => 0.115 + 1.24 * age(n) - 0.17 * smooth(50, 365, n)
/** Wie groß die Schale ist. Eine junge Pflanze steht in einer kleineren. */
export const potOf = (n: number) => 0.38 + 0.62 * Math.min(1, age(n)) ** 0.82
/** Halbmesser des Polsters unter jedem Büschel */
export const padOf = (n: number, tuftSize: number) => tuftSize * lerp(0.26, 0.58, smooth(12, 100, n))
/** Wie viel Höhe das Bild zeigt */
export const viewOf = (n: number) => 0.58 + 1.44 * age(n) - 0.2 * smooth(50, 365, n)

/**
 * Rechnet die Form für einen Stand aus. `shoots` und `blooms` legen fest, wie viele Teile es gibt, `rooted` und
 * `settled`, wie viele Triebe und Blüten davon schon da waren: Die übrigen entfalten sich beim Wachsen. `stalked` = Die
 * Blüten bekommen Stiele, auch wenn sie in diesem Stand keine Dicke mehr haben.
 */
function shape(n: number, records: number, shoots: number, blooms: number, cap: number, standing = shoots - 1, settled = blooms, stalked = n < 34): Form & Pick<Tree, 'newest' | 'newestSide' | 'bloom' | 'bloomSide' | 'top'> {
  const grown = (birth: number) => clamp01(n - birth + 1)
  const pot = potOf(n)
  const high = heightOf(n)
  const foot = (SOIL.y + SOIL.dome) * pot - 0.012
  const thick = thickOf(n)
  const stand: Stand = { n, shoots, standing, high, thick, pot, foot }

  // Wie viele Triebe jeder Ast trägt, der Ast allein und mit allem, was an ihm hängt
  const own = LIMBS.map(() => 0)
  for (let k = 1; k <= shoots; k++) own[SHOOTS[k - 1].limb] += Math.max(k === 1 ? 1 : 0, grown(k))
  const carried = [...own]
  for (let i = LIMBS.length - 1; i > 0; i--) if (LIMBS[i].from > 0) carried[LIMBS[i].from] += carried[i]

  const wood = new Mesh((shoots > 24 ? 6700 : 4300) + 30 * Math.min(shoots, 130) + 21 * Math.max(0, shoots - 130))

  const leaves = foliageOf(n)
  const { cloud, tuftSize, leafSize } = leaves
  // Abstand der Büschel. Im sehr alten Baum rücken sie zusammen, damit zwischen den Wolken Luft bleibt.
  const spread = (0.048 + 0.16 / (n + 1) ** 0.6) * (1 + (n / 420) ** 2) ** -0.19
  // Der zweite Trieb eines Asts beginnt gemächlich, sonst machte sein Büschel einen Satz.
  const wideOf = (limb: number) => {
    const more = Math.max(0, own[limb] - 1)
    return (spread * more * 1.02) / Math.sqrt(more + 0.25)
  }

  // Der Stamm mit seinen Wurzeln und die Äste
  const bosses = LIMBS.flatMap((l, i) =>
    i > 0 && l.from === 0 && l.birth <= shoots ? [{ at: l.at, turn: (l.turn * Math.PI) / 180, thick: 0.0037 * carried[i] ** 0.6 * grown(l.birth) }] : [],
  )
  const trunk = growTrunk(wood, stand, bosses)
  growStumps(wood, stand, trunk)
  const ways = growLimbs(wood, stand, trunk, carried, grown, (i) => wideOf(i) * 0.42 * cloud)

  // Die Triebe mit ihren Blättern
  // Die Plätze der Blätter ändern sich erst spät, sonst schwebten einige neben ihrem Zweig.
  const loose = cloud ** 1.5
  const dense = smooth(10, 42, n)
  const padSpot = new Float32Array(shoots * 4)
  const padTurn = new Int8Array(shoots * 4)
  let newest: Vec = trunk.points[trunk.points.length - 1]
  let newestSide: Vec = [0, 0, 0]

  // Mitte, Breite und Richtung der Blattwolke an jedem Ast
  const clouds = LIMBS.map((_, i) => {
    const { points, toward: way } = ways[i]
    const end = points[points.length - 1]
    const middle = i === 0 ? add(end, mul(way, -wideOf(0) * 0.42 * cloud)) : ([...end] as Vec)
    const wide = wideOf(i)
    // Eine Wolke liegt auf ihrem Ast, ein einzelnes Büschel sitzt an seinem Ende.
    middle[1] += cloud * tuftSize * (i === 0 ? 0.1 : 0.28) * clamp01(wide / tuftSize || 0)
    return { middle, way, side: cross(UP, way) as Vec, wide, dome: wide * (i === 0 ? 0.8 : 0.4), tangent: unit(sub(end, points[points.length - 3])) }
  })

  // Wo jeder Trieb in seiner Wolke sitzt
  const spots = Array.from({ length: shoots }, (_, i) => {
    const { limb, slot } = SHOOTS[i]
    const c = clouds[limb]
    const [along, across] = placeOf(limb, slot)
    const x = along * spread
    const z = across * spread
    const inner = c.wide > 0 ? (spread * Math.sqrt(slot)) / (c.wide + 0.02) : 0
    const { dome } = c
    const y = dome * (1 - inner * inner) - dome * 0.35 + (slot > 0 ? dice(i + 1, 1) - 0.5 : 0) * tuftSize * 0.36 * cloud
    const middle: Vec = [c.middle[0] + c.way[0] * x + c.side[0] * z, c.middle[1] + y, c.middle[2] + c.way[2] * x + c.side[2] * z]
    const high = lerp(0.55, 1 - inner * inner, clamp01(c.wide / tuftSize / 1.2 || 0))
    return { x, z, high, middle, g: i === 0 ? 1 : grown(i + 1) }
  })

  // Die Zweige dorthin. Je mehr Triebe an einem hängen, desto dicker ist er.
  const hangs = new Float32Array(shoots)
  for (let i = shoots - 1; i >= 0; i--) {
    hangs[i] += spots[i].g
    if (TWIGS[i].from >= 0) hangs[TWIGS[i].from] += hangs[i]
  }
  const twigs: (Curve | null)[] = []
  for (let i = 0; i < shoots; i++) {
    const { limb, slot } = SHOOTS[i]
    // Die späten sind so klein, dass weniger Stücke genügen.
    const steps = i < 130 ? 6 : 4
    if (slot === 0) {
      twigs.push(null)
      continue
    }
    const { middle, g } = spots[i]
    const way = ways[limb]
    const { from, at } = TWIGS[i]
    let a: Vec
    let toward: Vec
    let holder = way.tip * 1.1
    const parent = from >= 0 ? twigs[from] : null
    if (parent) {
      a = curveAt(parent, at)
      toward = unit(sub(curveAt(parent, at + 0.1), curveAt(parent, at - 0.1)))
      holder = twigThick(hangs[from]) * 0.85
    } else {
      const { points } = way
      const long = Math.hypot(...sub(points[points.length - 1], points[0])) + 0.001
      const u = limb === 0 ? 1 - Math.min(0.17, 0.012 + 0.024 * Math.sqrt(slot)) : clamp01(1 - Math.min(0.66, (at * spread) / long))
      a = pointOn(points, u)
      toward = unit(sub(pointOn(points, u + 0.04), pointOn(points, u - 0.04)))
      if (limb !== 0) holder = lerp(way.thick, way.tip, u ** 0.75) * 0.8
    }
    // Er endet mitten im Büschel und läuft davor ein Stück darunter entlang.
    const d: Vec = [middle[0], middle[1] - tuftSize * lerp(0.05, 0.3, dense) * loose, middle[2]]
    const step = sub(d, a)
    const far = Math.hypot(...step)
    const bow = (dice(i, 46) - 0.5) * 0.5 * far
    const aside: Vec = [-step[2] / (far || 1), 0, step[0] / (far || 1)]
    const bent = 0.25 + 0.75 * cloud
    const b: Vec = [0, 1, 2].map((q) => a[q] + lerp(step[q] * 0.33, (toward[q] * 0.55 + (step[q] / (far || 1)) * 0.45) * far * 0.36 + aside[q] * bow, bent)) as Vec
    const c: Vec = [0, 1, 2].map((q) => a[q] + step[q] * lerp(0.67, 0.76, bent) - aside[q] * bow * 0.7 * bent) as Vec
    c[1] -= bent * Math.min(far * 0.22, tuftSize * 0.3)
    const curve: Curve = g >= 1 ? { a, b, c, d } : { a, b: add(a, mul(sub(b, a), g)), c: add(a, mul(sub(c, a), g)), d: add(a, mul(step, g)) }
    twigs.push(curve)
    const size = Math.min(holder, twigThick(hangs[i])) * (g > 0 ? lerp(0.5, 1, g) : 0)
    const end = Math.min(size * 0.8, twigThick(0.55))
    wood.tube(
      Array.from({ length: steps + 1 }, (_, t) => curveAt(curve, t / steps)),
      3,
      Array.from({ length: steps + 1 }, (_, t) => (g > 0 ? lerp(size, end, t / steps) : 0)),
      [i, 1 / high],
      i + 1 > standing ? 64 : 0,
    )
  }

  const tufts: (Tuft & { limb: number })[] = []
  for (let k = 1; k <= shoots; k++) {
    const { limb, slot } = SHOOTS[k - 1]
    const { x, z, high, middle, g } = spots[k - 1]
    const c = clouds[limb]
    const way = ways[limb]
    const twig = twigs[k - 1]
    // Der erste Trieb eines Asts sitzt an seinem Ende und hat keinen eigenen Zweig.
    const from = twig ? twig.a : pointOn(way.points, limb === 0 ? 0.62 : 0.4)
    const tip = twig ? twig.d : way.points[way.points.length - 1]
    const along = twig ? unit(add(sub(tip, twig.a), [0, 0.02, 0])) : limb === 0 ? UP : c.tangent
    if (k === shoots) {
      newest = slot > 0 ? middle : tip
      // Hinten in seiner Wolke oder an einem Ast hinter dem Stamm wäre er von vorn verdeckt.
      const branch = limb === 0 ? 0 : 0.55
      newestSide = mul([(newest[0] - c.middle[0]) / (c.wide + 0.02) + c.way[0] * branch, 0, (newest[2] - c.middle[2]) / (c.wide + 0.02) + c.way[2] * branch], cloud)
    }
    // Das Polster füllt die Mitte des Büschels, sonst sähe man zwischen den Stielen hindurch.
    padSpot.set([middle[0], middle[1] - tuftSize * 0.08, middle[2], padOf(n, tuftSize) * smooth(11, 17, n) * g], (k - 1) * 4)
    // Wie die Wolke an dieser Stelle gewölbt ist: Davon hängt ab, ob ein Blatt Licht bekommt.
    const bulge = unit([(c.way[0] * x + c.side[0] * z) / (c.wide + tuftSize), 0.75, (c.way[2] * x + c.side[2] * z) / (c.wide + tuftSize)])
    padTurn.set([bulge[0] * 127, bulge[1] * 127, bulge[2] * 127, high * 127], (k - 1) * 4)
    tufts.push({ limb, twig, from, tip, along, middle, bulge, high, g })
  }
  const { leafSpot, leafTurn, leafLook, top: leafTop } = growLeaves(n, tufts, standing, leaves, cap)
  let top = leafTop

  // Die Blüten, dahinter die Knospen: bei jungen Pflanzen auf einem kurzen Stiel, später außen auf der Wolke.
  const bloomSpot = new Float32Array(blooms * 4)
  const bloomTurn = new Int8Array(blooms * 4)
  const bloomOpen = new Uint8Array(blooms * 4)
  let bloom: Vec | null = null
  let bloomSide: Vec = [0, 0, 0]
  const bloomSize = 0.0125 + 0.045 / (n + 1) ** 0.36
  const stalks = smooth(34, 20, n)
  for (let b = 0; b < blooms; b++) {
    const { limb, far, turn, mate, beside } = BLOSSOMS[b]
    const out = flat(turn)
    const first = b === 0 ? 1 : 0
    /** Die wievielte vor der letzten sie ist. Ab 0 ist sie noch eine Knospe. */
    const rank = records - b
    const up = unit([out[0] * far * 1.1, 0.8, out[2] * far * 1.1])
    const next = unit(cross(up, [Math.sin(beside), 0.2, Math.cos(beside)]))
    // Neben ihr, nie darunter: Am Rand der Wolke hinge sie sonst frei in der Luft.
    next[1] = Math.abs(next[1]) * 0.6
    // Gibt es ihren Ast nicht, steht sie an der Spitze. Nach den Regeln der App kommt das nicht vor.
    const there = LIMBS[limb].birth <= shoots
    const swell = swellOf(rank, records)
    const rooted = there ? smooth(0.4, 1.6, n) * grown(LIMBS[limb].birth) : 0
    /** Wie weit sich ihr Stiel gestreckt hat: Eine kleine Knospe sitzt noch zwischen den Blättern. */
    const risen = lerp(0.26, 1, (rank > 0 ? 1 : swell / 0.9) * (first ? 1 : rooted))
    /** Ihr Platz an einem Ast: vorn am Zweig und auf der Wolke */
    const placeAt = (i: number): Vec => {
      const c = clouds[i]
      const { tip } = tufts[LIMBS[i].birth - 1]
      const stalk = (first ? 0.066 : 0.058 + 0.03 * dice(b, 74)) * risen
      const stem = unit(first ? [0.16, 1, 0.12] : [out[0] * 0.75, 0.95, out[2] * 0.3 + 0.32])
      const a = (out[0] * c.way[0] + out[2] * c.way[2]) / 1.2
      const q = (out[0] * c.side[0] + out[2] * c.side[2]) / 0.92
      // Eine kleine Wolke hat noch Lücken, dort bleibt sie näher an der Mitte.
      const wide = (far * c.wide * 0.86 * smooth(0, 14, own[i])) / Math.hypot(a, q) + tuftSize * 0.32 * far
      const high = c.dome * (0.65 - 0.85 * far * far) + tuftSize * (0.4 - 0.25 * far)
      return [0, 1, 2].map((k) =>
        lerp(tip[k] + stem[k] * stalk, c.middle[k] + out[k] * wide + (k === 1 ? high : 0) + up[k] * leafSize * (rank > 0 ? 0.5 : 0.2), cloud) + (mate > 0 ? next[k] * bloomSize * 1.4 : 0),
      ) as Vec
    }
    const at = placeAt(there ? limb : 0)
    const face = unit([up[0] + out[0] * 0.25, up[1] * 0.8, up[2] + out[2] * 0.3 + 0.4])
    const size = bloomSize * (0.88 + 0.24 * dice(b, 76)) * swell * (rank > 0 ? 1 : rooted)
    const open = openOf(rank, records)
    if (stalked) {
      const { tip } = tufts[LIMBS[there ? limb : 0].birth - 1]
      const thin = Math.min(0.0021, ways[there ? limb : 0].tip) * stalks * clamp01(size * 200)
      const mid: Vec = [lerp(tip[0], at[0], 0.5), lerp(tip[1], at[1], 0.5) + 0.008 * risen, lerp(tip[2], at[2], 0.5)]
      // Er wird nach oben schmaler. Unter der Knospe verdickt er sich und steckt ein Stück in ihrem Kelch.
      const end: Vec = [at[0], at[1] + size * lerp(0.16, -0.1, open), at[2]]
      const neck = add(end, mul(unit(sub(mid, end)), size * 0.42))
      wood.tube([tip, mid, neck, end], 5, [thin, thin * 0.8, thin * 0.7, Math.max(thin * 0.7, size * stalks * lerp(0.17, 0.05, open))], [9, 1 / high], b >= settled ? 127 : LIMBS[limb].birth > standing ? 64 : 0)
    }
    bloomSpot.set([...at, size], b * 4)
    bloomTurn.set([face[0] * 127, face[1] * 127, face[2] * 127, (dice(b, 77) * 2 - 1) * 127], b * 4)
    bloomOpen[b * 4] = open * 255
    if (rank <= 0) continue
    top = Math.max(top, at[1] + bloomSize)
    bloom = at
    bloomSide = mul(add(mul(out, 0.5), mul(clouds[limb].way, limb === 0 ? 0 : 0.4)), cloud)
  }

  return {
    woodSpot: wood.spot.subarray(0, wood.points * 3),
    woodNormal: wood.normal.subarray(0, wood.points * 4),
    woodSkin: wood.skin.subarray(0, wood.points * 4),
    woodLook: wood.look.subarray(0, wood.points * 4),
    woodIndex: wood.index.subarray(0, wood.corners),
    leafSpot,
    leafTurn,
    leafLook,
    padSpot,
    padTurn,
    bloomSpot,
    bloomTurn,
    bloomOpen,
    newest,
    newestSide,
    bloom,
    bloomSide,
    top,
  }
}

/** Lässt die Blätter weg, die weder vorher noch nachher eine Größe haben. */
function trimmed(form: Form, before: Tree['before']) {
  const { leafSpot, leafTurn, leafLook } = form
  let to = 0
  for (let from = 0; from < leafSpot.length; from += 4) {
    if (leafSpot[from + 3] === 0 && (!before || before.leafSpot[from + 3] === 0)) continue
    leafSpot.copyWithin(to, from, from + 4)
    before?.leafSpot.copyWithin(to, from, from + 4)
    leafLook.copyWithin(to, from, from + 4)
    leafTurn.copyWithin(to * 3, from * 3, from * 3 + 12)
    to += 4
  }
  form.leafSpot = leafSpot.subarray(0, to)
  form.leafLook = leafLook.subarray(0, to)
  form.leafTurn = leafTurn.subarray(0, to * 3)
  if (before) before.leafSpot = before.leafSpot.subarray(0, to)
}

/** Der Baum in dieser Größe. Mit `from` kommt dazu, wie er davor aussah, damit er von dort aus wachsen kann. */
export function growTree(size: Size, from?: Size): Tree {
  const n = Math.max(0, Math.min(MOST_SHOOTS, size.shoots))
  const r = n === 0 ? 0 : Math.max(0, Math.min(MOST_BLOSSOMS, Math.floor(size.blooms)))
  const shoots = Math.max(1, Math.ceil(n))
  const all = Math.min(BLOSSOMS.length, r + budsAfter(r))
  const standing = from ? Math.ceil(from.shoots) : shoots - 1
  /** Mehr Blätter hat kein Trieb, weder vorher noch nachher. */
  const cap = Math.ceil(Math.max(foliageOf(n).many, from ? foliageOf(Math.min(n, from.shoots)).many : 0))
  const stalked = Math.min(n, from?.shoots ?? n) < 34
  const { newest, newestSide, bloom, bloomSide, top, ...form } = shape(n, r, shoots, all, cap, standing, from ? Math.min(r, from.blooms) + budsAfter(from.blooms) : all, stalked)
  let before: Tree['before'] = null
  let topBefore = top
  if (from) {
    const was = shape(Math.max(0, Math.min(n, from.shoots)), Math.max(0, Math.min(r, from.blooms)), shoots, all, cap, undefined, undefined, stalked)
    topBefore = was.top
    before = { woodSpot: was.woodSpot, leafSpot: was.leafSpot, padSpot: was.padSpot, bloomSpot: was.bloomSpot }
    for (let b = 0; b < all; b++) form.bloomOpen[b * 4 + 1] = was.bloomOpen[b * 4]
  } else for (let b = 0; b < all; b++) form.bloomOpen[b * 4 + 1] = form.bloomOpen[b * 4]
  trimmed(form, before)
  return { shoots: n, blooms: r, shootsBefore: from ? Math.min(n, from.shoots) : n, form, before, newest, newestSide, bloom, bloomSide, top, topBefore }
}
