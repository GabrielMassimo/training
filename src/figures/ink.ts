// Der Zeichenstift: macht aus runden Körpern im Raum eine flache Tuschezeichnung.
//
// Jede Form besteht aus Scheiben (`Disc`), die zu Ketten verbunden sind: ein Arm etwa aus
// zwanzig Querschnitten vom Ellenbogen bis zum Handgelenk. Der Umriss ist die Hülle darum.
// Gezeichnet wird jede Form in Lagen: erst etwas größer in Tusche, das ergibt die Kontur, dann im
// Schattenton, dann kleiner im hellen Ton. Auf der Schattenseite ist die Kontur dicker, deshalb
// schwillt sie an und ab wie mit der Feder gezogen.

import {
  add,
  clamp,
  dot,
  ease,
  from,
  mix,
  times,
  type Spot,
  type V3,
  type View,
} from './space'

/** Richtung zum Licht: von links oben, vom Betrachter aus gesehen */
const LIGHT: Spot = { x: -0.42, y: -0.91 }

/**
 * Mindestens so viele Befehle bekommt jede Form aus mehreren Teilen. Bei weniger wählen Edge und Chrome
 * am PC einen anderen Weg, sie zu füllen, und der stürzt bei manchen Handhaltungen ab. Dann sind alle
 * Leinwände der Seite für einen Moment leer. Sicher ist erst das Zeichnen über den Prozessor (ExerciseFigure.tsx),
 * das hier ist die zweite Vorkehrung.
 */
const AMPLE = 120

/** Füllt einen Umriss bis AMPLE auf: ein Strich der Länge null auf der Ecke x, y. Zu sehen ist davon nichts. */
function ample(path: Path2D, steps: number, x: number, y: number) {
  if (steps < AMPLE) path.moveTo(x, y)
  for (let i = steps; i < AMPLE; i += 1) path.lineTo(x, y)
}

/** Eine Ellipse auf dem Blatt: Mitte und Ausdehnung (als Matrix, so lässt sie sich in jede Richtung messen) */
export interface Disc {
  x: number
  y: number
  xx: number
  xy: number
  yy: number
}

export type Chain = Disc[]

/**
 * So weit wird eine Form in Richtung (nx, ny) größer gezeichnet. s: 0 = Anfang der Kette, 1 = Ende,
 * half: halbe Dicke der Form in dieser Richtung
 */
type Grow = (nx: number, ny: number, s: number, half: number) => number

interface Sink {
  moveTo: (x: number, y: number) => void
  lineTo: (x: number, y: number) => void
  closePath: () => void
}

/** Farbtöne einer Form: im Licht, im Schatten */
export interface Tone {
  lit: string
  shade: string
  /** Farbe der Schraffur */
  line: string
}

export type ToneName =
  | 'skin'
  | 'skinFar'
  | 'shirt'
  | 'shirtFar'
  | 'shorts'
  | 'shortsFar'
  | 'hair'
  | 'shoe'
  | 'shoeFar'
  | 'pad'
  | 'steel'
  | 'steelFar'
  | 'iron'
  | 'ironFar'

export type Palette = Record<ToneName, Tone> & { ink: string; glow: string; fibre: string; paper: string }

export type Rgb = [number, number, number]

const blend = (a: Rgb, b: Rgb, t: number): Rgb => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
]
const css = (c: Rgb) => `rgb(${c.map(Math.round).join(' ')})`

/** Farben aus dem Design, aus denen alle Töne gemischt werden */
export interface Inks {
  paper: Rgb
  ivory: Rgb
  ink: Rgb
  warm: Rgb
  glow: Rgb
}

/** Alle Töne entstehen aus Papier und Tusche, wie beim Lavieren: mehr oder weniger verdünnt. */
export function mixPalette({ paper, ivory, ink, warm, glow }: Inks, small: boolean): Palette {
  // Verdünnte Tusche ist wärmer als ein Grau aus Papier und Tusche.
  const sepia = (base: Rgb, n: number): Rgb =>
    blend(blend(base, ink, n), blend(warm, ink, clamp(n * 1.15 - 0.1)), 0.42 * Math.sin(Math.PI * clamp(n)))
  const wash = (lit: number, shade: number, line = 0.75, base = paper): Tone => ({
    lit: css(sepia(base, lit)),
    shade: css(sepia(base, shade)),
    line: css(sepia(base, line)),
  })
  const skin = blend(ivory, warm, 0.16)
  // Groß trägt die Schraffur die Töne, die Flächen darunter bleiben hell wie Papier. Klein ist für
  // Striche kein Platz, dort sind die Flächen selbst dunkler.
  const cloth: Omit<Palette, 'ink' | 'glow' | 'fibre' | 'paper'> = small
    ? {
        skin: wash(0, 0.13, 0.72, skin),
        skinFar: wash(0.16, 0.28, 0.72, skin),
        shirt: wash(0.2, 0.33, 0.8),
        shirtFar: wash(0.38, 0.47, 0.85),
        shorts: wash(0.72, 0.84, 1),
        shortsFar: wash(0.82, 0.9, 1),
        hair: wash(0.78, 0.92, 1),
        shoe: wash(0.02, 0.2, 0.75, ivory),
        shoeFar: wash(0.24, 0.36, 0.8),
        pad: wash(0.42, 0.58, 0.9, blend(paper, warm, 0.25)),
        steel: wash(0.1, 0.28, 0.7),
        steelFar: wash(0.12, 0.2, 0.5),
        iron: wash(0.74, 0.9, 1),
        ironFar: wash(0.6, 0.74, 0.9),
      }
    : {
        skin: wash(0, 0.05, 0.85, skin),
        skinFar: wash(0.1, 0.15, 0.85, skin),
        shirt: wash(0.09, 0.15, 0.9),
        shirtFar: wash(0.2, 0.26, 0.95),
        shorts: wash(0.5, 0.6, 1),
        shortsFar: wash(0.6, 0.68, 1),
        hair: wash(0.68, 0.78, 1),
        shoe: wash(0.02, 0.1, 0.85, ivory),
        shoeFar: wash(0.16, 0.24, 0.9),
        pad: wash(0.26, 0.4, 0.95, blend(paper, warm, 0.3)),
        steel: wash(0.04, 0.16, 0.8),
        steelFar: wash(0.08, 0.14, 0.6),
        iron: wash(0.68, 0.84, 1),
        ironFar: wash(0.5, 0.64, 0.95),
      }
  return {
    ...cloth,
    ink: css(ink),
    glow: css(glow),
    fibre: css(blend(glow, ink, 0.5)),
    paper: css(paper),
  }
}

interface FormOptions {
  tone: ToneName
  /** Stärke der Kontur, 1 = üblich, 0 = keine */
  ink?: number
  /** Die Kontur beginnt erst nach diesem Teil der Kette, damit die Form weich aus der dahinter wächst. */
  fade?: number
  /** Wie weit der Schatten in die Form reicht, 1 = üblich */
  shade?: number
}

/** Kleine, immer gleiche Unregelmäßigkeit zu einer Nummer, −1 bis 1. So wirken Striche von Hand gezogen. */
export const wobble = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return (x - Math.floor(x)) * 2 - 1
}

/** Anfang, Bogen, Ende eines Strichs auf dem Blatt */
export type Arc = [Spot, Spot, Spot]

export class Pen {
  /** Grenzen von allem, was gezeichnet wurde */
  readonly box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity }
  /** Befehle im Umriss, der gerade entsteht, und seine letzte Ecke */
  private steps = 0
  private corner = { x: 0, y: 0 }

  /**
   * px: so viele Zentimeter sind ein Punkt auf dem Bildschirm. small: vereinfachte Fassung für
   * Listen. Ohne ctx wird nur gemessen.
   */
  constructor(
    readonly view: View,
    readonly tones: Palette,
    readonly px: number,
    readonly small: boolean,
    private readonly ctx: CanvasRenderingContext2D | null,
  ) {}

  /** Eine runde Form mit den Halbachsen axes, wie sie der Betrachter sieht */
  disc(center: V3, ...axes: V3[]): Disc {
    const c = this.view.flat(center)
    const d: Disc = { x: c.x, y: c.y, xx: 0.0004, xy: 0, yy: 0.0004 }
    for (const axis of axes) {
      const a = this.view.flat(axis)
      d.xx += a.x * a.x
      d.xy += a.x * a.y
      d.yy += a.y * a.y
    }
    return d
  }

  /** Kugel */
  ball = (center: V3, r: number): Disc => {
    const c = this.view.flat(center)
    return { x: c.x, y: c.y, xx: r * r, xy: 0, yy: r * r }
  }

  /** Wie sehr eine Fläche zum Betrachter zeigt: 1 = ganz, 0 = von der Kante, −1 = abgewandt */
  faces = (normal: V3) => dot(normal, this.view.eye)

  /** Wie sehr eine Richtung vom Licht wegzeigt: 1 = ganz in den Schatten */
  dark = (dir: V3) => {
    const d = this.view.flat(dir)
    return -(d.x * LIGHT.x + d.y * LIGHT.y)
  }

  private grown(x: number, y: number) {
    const b = this.box
    if (x < b.left) b.left = x
    if (x > b.right) b.right = x
    if (y < b.top) b.top = y
    if (y > b.bottom) b.bottom = y
  }

  private polygon(path: Sink, points: number[]) {
    let area = 0
    const n = points.length
    for (let i = 0; i < n; i += 2) {
      const j = (i + 2) % n
      area += points[i] * points[j + 1] - points[j] * points[i + 1]
    }
    // Alle Teile laufen in dieselbe Richtung, sonst löschen sie sich beim Füllen gegenseitig aus.
    if (area >= 0) {
      path.moveTo(points[0], points[1])
      for (let i = 2; i < n; i += 2) path.lineTo(points[i], points[i + 1])
    } else {
      path.moveTo(points[n - 2], points[n - 1])
      for (let i = n - 4; i >= 0; i -= 2) path.lineTo(points[i], points[i + 1])
    }
    path.closePath()
    this.steps += n / 2 + 1
    this.corner = { x: points[0], y: points[1] }
  }

  private ellipse(path: Sink, d: Disc, grow: Grow, s: number) {
    const points: number[] = []
    const r = Math.sqrt(Math.max(d.xx, d.yy))
    const steps = this.small ? (r < 10 ? 10 : 20) : r < 3 ? 12 : r < 13 ? 22 : 44
    // Gleichmäßig um die Ellipse herum, auch wenn sie sehr flach ist: entlang ihrer Hauptachsen
    const half = (d.xx + d.yy) / 2
    const diff = Math.hypot((d.xx - d.yy) / 2, d.xy)
    const long = Math.sqrt(half + diff)
    const short = Math.sqrt(Math.max(0.0004, half - diff))
    const tilt = 0.5 * Math.atan2(2 * d.xy, d.xx - d.yy)
    const ux = Math.cos(tilt)
    const uy = Math.sin(tilt)
    for (let i = 0; i < steps; i += 1) {
      const angle = (i / steps) * 2 * Math.PI
      const a = Math.cos(angle)
      const b = Math.sin(angle)
      const len = Math.hypot(a / long, b / short)
      const na = a / long / len
      const nb = b / short / len
      const nx = na * ux - nb * uy
      const ny = na * uy + nb * ux
      const g = grow(nx, ny, s, a * long * na + b * short * nb)
      const x = d.x + a * long * ux - b * short * uy + nx * g
      const y = d.y + a * long * uy + b * short * ux + ny * g
      points.push(x, y)
      this.grown(x, y)
    }
    this.polygon(path, points)
  }

  private trace(path: Sink, chain: Chain, grow: Grow) {
    const last = chain.length - 1
    if (last === 0) {
      this.ellipse(path, chain[0], grow, 0)
      return
    }
    let nx = 0
    let ny = 1
    const sides = chain.map((d, i) => {
      const a = chain[Math.max(0, i - 1)]
      const b = chain[Math.min(last, i + 1)]
      const len = Math.hypot(b.x - a.x, b.y - a.y)
      if (len > 0.05) {
        nx = -(b.y - a.y) / len
        ny = (b.x - a.x) / len
      }
      const s = i / last
      return [...support(d, nx, ny, grow, s), ...support(d, -nx, -ny, grow, s)]
    })
    for (let i = 0; i < last; i += 1) {
      const a = sides[i]
      const b = sides[i + 1]
      this.polygon(path, [a[0], a[1], b[0], b[1], b[2], b[3], a[2], a[3]])
    }
    this.ellipse(path, chain[0], grow, 0)
    this.ellipse(path, chain[last], grow, 1)
    // Zeigt ein Glied zum Betrachter, liegen die Querschnitte fast aufeinander. Dann zählt jeder.
    for (let i = 1; i < last; i += 1) {
      const a = chain[i - 1]
      const b = chain[i + 1]
      const r = Math.sqrt(Math.min(chain[i].xx, chain[i].yy))
      if (Math.hypot(b.x - a.x, b.y - a.y) < r * 0.55) this.ellipse(path, chain[i], grow, i / last)
    }
  }

  private outline(chains: Chain[], grow: Grow): Path2D | null {
    if (!this.ctx) {
      const nothing = { moveTo: () => {}, lineTo: () => {}, closePath: () => {} }
      for (const chain of chains) this.trace(nothing, chain, grow)
      return null
    }
    const path = new Path2D()
    this.steps = 0
    for (const chain of chains) this.trace(path, chain, grow)
    ample(path, this.steps, this.corner.x, this.corner.y)
    return path
  }

  private fill(path: Path2D | null, color: string, alpha = 1) {
    if (!this.ctx || !path) return
    this.ctx.globalAlpha = alpha
    this.ctx.fillStyle = color
    this.ctx.fill(path)
    this.ctx.globalAlpha = 1
  }

  /** Zeichnet Ketten als eine zusammenhängende Form: Kontur, Schatten, Licht. */
  form(chains: Chain[], { tone, ink = 1, fade = 0, shade = 1 }: FormOptions) {
    const t = this.tones[tone]
    const base = (this.small ? 0.62 : 1) * this.px * ink
    // Wo die Form aus der dahinter wächst, liegt die Tusche ganz unter der Farbe, sonst schaut ihr
    // Rand als feine Linie hervor.
    const under = -0.6 * this.px
    if (ink > 0) {
      const contour = this.outline(chains, (nx, ny, s) => {
        const light = nx * LIGHT.x + ny * LIGHT.y
        // Die Hand drückt mal mehr, mal weniger auf.
        const press = this.small ? 1 : 1 + 0.16 * Math.sin(s * 13 + nx * 4) + 0.1 * Math.sin(s * 31 + ny * 6)
        const width = base * press * (0.72 + 0.62 * clamp(-light) - 0.24 * clamp(light))
        return fade > 0 ? mix(under, width, ease(fade * 0.45, fade, s)) : width
      })
      this.fill(contour, this.tones.ink)
    }
    const body = this.outline(chains, () => 0)
    this.fill(body, shade > 0 ? t.shade : t.lit)
    if (shade > 0 && this.ctx) {
      const lit = this.outline(chains, (nx, ny, s, half) => {
        const light = nx * LIGHT.x + ny * LIGHT.y
        const soft = fade > 0 ? ease(0, fade * 1.4, s) : 1
        return -shade * soft * 0.5 * clamp(0.1 - light) * half
      })
      this.fill(lit, t.lit)
    }
    return body
  }

  /** Weiche Linie durch Punkte im Raum. inside: Nur innerhalb dieser Form ist sie zu sehen. */
  line(spots: V3[], width: number, color: string, alpha = 1, inside: Path2D | null = null) {
    if (spots.length < 2) return
    const points = spots.map((p) => this.view.flat(p))
    if (!inside) for (const p of points) this.grown(p.x, p.y)
    const c = this.ctx
    if (!c) return
    if (inside) {
      c.save()
      c.clip(inside)
    }
    c.globalAlpha = alpha
    c.strokeStyle = color
    c.lineWidth = width * this.px
    c.lineCap = 'round'
    c.lineJoin = 'round'
    c.beginPath()
    c.moveTo(points[0].x, points[0].y)
    if (points.length === 2) c.lineTo(points[1].x, points[1].y)
    else {
      // Weich durch die Punkte
      for (let i = 1; i < points.length - 1; i += 1) {
        const p = points[i]
        const q = points[i + 1]
        const end = i === points.length - 2 ? q : { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }
        c.quadraticCurveTo(p.x, p.y, end.x, end.y)
      }
    }
    c.stroke()
    c.globalAlpha = 1
    if (inside) c.restore()
  }

  /** Ein gebogener Strich für `strokes` */
  arc = (a: V3, b: V3, c: V3): Arc => [this.view.flat(a), this.view.flat(b), this.view.flat(c)]

  /** Viele kurze Striche in einem Zug, das spart Zeit. */
  strokes(lines: Arc[], width: number, color: string, alpha: number) {
    const c = this.ctx
    if (!c || lines.length === 0) return
    c.globalAlpha = alpha
    c.strokeStyle = color
    c.lineWidth = width * this.px
    c.lineCap = 'round'
    c.beginPath()
    for (const [a, b, d] of lines) {
      c.moveTo(a.x, a.y)
      c.quadraticCurveTo(b.x, b.y, d.x, d.y)
    }
    c.stroke()
    c.globalAlpha = 1
  }

  /**
   * Schraffur quer über eine Kette, wie im Kupferstich: Die Striche setzen am Rand der Schattenseite
   * kräftig an und laufen nach innen spitz aus. reach: wie weit sie reichen (1 = bis zur Mitte),
   * gap: Abstand in Punkten auf dem Bildschirm, width: Stärke am Rand, full: Stärke von Strichen über
   * die ganze Breite, für dunklen Stoff und alles, was hinten liegt.
   *
   * long: wahre Länge des Glieds in Zentimetern. Daran hängt die Zahl der Striche. So springt sie
   * nicht, wenn sich das Glied neigt, die Striche rücken nur zusammen und werden feiner.
   */
  hatch(
    inside: Path2D | null,
    chain: Chain,
    long: number,
    color: string,
    { reach = 0.8, gap = 2.3, width = 0.8, full = 0, alpha = 0.7, slant = 0.4, start = 0, end = 1 } = {},
  ) {
    const c = this.ctx
    if (this.small || !c || !inside) return
    const last = chain.length - 1
    // Länge der Kette auf dem Blatt
    const mile = [0]
    for (let i = 1; i <= last; i += 1) {
      mile.push(mile[i - 1] + Math.hypot(chain[i].x - chain[i - 1].x, chain[i].y - chain[i - 1].y))
    }
    const total = mile[last]
    if (total < long * 0.06) return
    const path = new Path2D()
    const count = Math.max(2, Math.round(long / (gap * this.px)))
    const fine = clamp(total / long, 0.3, 1)
    let steps = 0
    let i = 0
    for (let k = 0; k <= count; k += 1) {
      const share = (k + 0.5 + 0.1 * wobble(k + last)) / (count + 1)
      if (share < start || share > end) continue
      const way = share * total
      while (i < last - 1 && mile[i + 1] < way) i += 1
      const a = chain[i]
      const b = chain[i + 1]
      const f = clamp((way - mile[i]) / (mile[i + 1] - mile[i] || 1))
      const d: Disc = {
        x: mix(a.x, b.x, f),
        y: mix(a.y, b.y, f),
        xx: mix(a.xx, b.xx, f),
        xy: mix(a.xy, b.xy, f),
        yy: mix(a.yy, b.yy, f),
      }
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
      const dx = (b.x - a.x) / len
      const dy = (b.y - a.y) / len
      // Strich vom Punkt p nach innen: cut lang, am Anfang thick breit, am Ende spitz. Alle laufen in
      // dieselbe Richtung herum, sonst blieben Löcher, wo sie sich kreuzen.
      const stroke = (p: [number, number], nx: number, ny: number, cut: number, thick: number, blunt: number) => {
        const h = ((thick * fine * this.px) / 2) * Math.sign(dx * ny - dy * nx)
        steps += 5
        const bow = cut * 0.16
        const mx = p[0] - nx * cut * 0.5 + dx * (cut * slant * 0.5 + bow)
        const my = p[1] - ny * cut * 0.5 + dy * (cut * slant * 0.5 + bow)
        const ex = p[0] - nx * cut + dx * cut * slant
        const ey = p[1] - ny * cut + dy * cut * slant
        path.moveTo(p[0] - dx * h, p[1] - dy * h)
        path.quadraticCurveTo(mx - dx * h, my - dy * h, ex - dx * h * blunt, ey - dy * h * blunt)
        path.lineTo(ex + dx * h * blunt, ey + dy * h * blunt)
        path.quadraticCurveTo(mx + dx * h, my + dy * h, p[0] + dx * h, p[1] + dy * h)
        path.closePath()
      }
      if (full > 0) {
        const p = support(d, -dy, dx, () => 0, 0)
        const wide = Math.hypot(p[0] - d.x, p[1] - d.y)
        stroke(p, -dy, dx, wide * 2, full * (1 + 0.2 * wobble(k * 5)), 1)
      }
      for (const side of [1, -1]) {
        const nx = -dy * side
        const ny = dx * side
        const dark = clamp(-(nx * LIGHT.x + ny * LIGHT.y) + 0.1)
        if (dark < 0.06) continue
        const p = support(d, nx, ny, () => 0, 0)
        const wide = Math.hypot(p[0] - d.x, p[1] - d.y)
        const cut = wide * reach * dark * (0.86 + 0.2 * wobble(k * 3 + side))
        stroke(p, nx, ny, cut, width * (0.45 + 0.75 * dark) * ease(0.08, 0.4, dark) * (1 + 0.15 * wobble(k * 9 + side)), 0.12)
      }
    }
    ample(path, steps, chain[0].x, chain[0].y)
    c.save()
    c.clip(inside)
    this.fill(path, color, alpha)
    c.restore()
  }

  /** Fasern im leuchtenden Muskel: feine Striche entlang along, nebeneinander entlang beside */
  fibres(inside: Path2D | null, center: V3, along: V3, beside: V3, alpha: number) {
    const c = this.ctx
    if (!c || !inside || this.small || alpha < 0.15) return
    const lines: [Spot, Spot, Spot][] = []
    const n = 5
    for (let k = 0; k < n; k += 1) {
      const y = ((k + 0.5) / n) * 2 - 1
      const long = Math.sqrt(1 - y * y) * (0.72 + 0.1 * wobble(k * 3))
      const p = (x: number, bow: number) => this.view.flat(from(center, [along, x], [beside, y * 0.78 + bow]))
      lines.push([p(-long, 0), p(0, y * 0.22), p(long, 0)])
    }
    c.save()
    c.clip(inside)
    this.strokes(lines, 0.5, this.tones.fibre, alpha * 0.55)
    c.restore()
  }

  /** Viele kleine Flächen als eine einzige, zum Beispiel die Haare auf dem Schädel */
  patches(collect: (add: (corners: V3[]) => void) => void, tone: ToneName) {
    const path = this.ctx ? new Path2D() : { moveTo: () => {}, lineTo: () => {}, closePath: () => {} }
    collect((corners) => {
      const points: number[] = []
      for (const corner of corners) {
        const p = this.view.flat(corner)
        this.grown(p.x, p.y)
        points.push(p.x, p.y)
      }
      this.polygon(path, points)
    })
    if (this.ctx) this.fill(path as Path2D, this.tones[tone].lit)
  }

  /**
   * Fester Körper mit geraden Kanten: die Hülle um seine Ecken, dazu die Flächen, die Licht
   * bekommen. round: so weit sind die Kanten abgerundet.
   */
  solid(corners: V3[], faces: { normal: V3; corners: V3[] }[], round: number, tone: ToneName, ink = 1) {
    const t = this.tones[tone]
    const hull = hullOf(corners.map((p) => this.view.flat(p)))
    const w = (this.small ? 0.55 : 0.75) * this.px * ink
    for (const p of hull) {
      this.grown(p.x - round - w, p.y - round - w)
      this.grown(p.x + round + w, p.y + round + w)
    }
    const c = this.ctx
    if (!c) return
    const shape = (points: Spot[]) => {
      const path = new Path2D()
      points.forEach((p, i) => (i === 0 ? path.moveTo(p.x, p.y) : path.lineTo(p.x, p.y)))
      path.closePath()
      return path
    }
    const body = shape(hull)
    c.save()
    c.lineJoin = 'round'
    if (ink > 0) {
      c.save()
      c.translate(w * 0.22, w * 0.3)
      c.lineWidth = 2 * (round + w * 0.9)
      c.strokeStyle = this.tones.ink
      c.fillStyle = this.tones.ink
      c.stroke(body)
      c.fill(body)
      c.restore()
    }
    const paint = (path: Path2D, color: string, r: number) => {
      c.fillStyle = color
      c.fill(path)
      if (r <= 0) return
      c.strokeStyle = color
      c.lineWidth = 2 * r
      c.stroke(path)
    }
    paint(body, t.shade, round)
    for (const face of faces) {
      if (this.faces(face.normal) <= 0.02 || this.lit(face.normal) < 0.42) continue
      paint(shape(face.corners.map((p) => this.view.flat(p))), t.lit, round * 0.55)
    }
    c.restore()
  }

  /** Wie viel Licht eine Fläche bekommt, 0 bis 1 */
  lit(normal: V3) {
    const n = this.view.flat(normal)
    return clamp(n.x * LIGHT.x * 0.9 + n.y * LIGHT.y * 0.9 + this.faces(normal) * 0.42)
  }

  /** Ganzer Ring, zum Beispiel die Rille einer Hantelscheibe */
  ring(center: V3, a: V3, b: V3, width: number, color: string, alpha = 1) {
    const c = this.ctx
    if (!c) return
    c.globalAlpha = alpha
    c.strokeStyle = color
    c.lineWidth = width * this.px
    c.beginPath()
    for (let i = 0; i < 28; i += 1) {
      const angle = (i / 28) * 2 * Math.PI
      const p = this.view.flat(from(center, [a, Math.cos(angle)], [b, Math.sin(angle)]))
      if (i === 0) c.moveTo(p.x, p.y)
      else c.lineTo(p.x, p.y)
    }
    c.closePath()
    c.stroke()
    c.globalAlpha = 1
  }

  /** Weiche leuchtende Stelle, sichtbar nur innerhalb von inside */
  glow(inside: Path2D | null, center: V3, axes: [V3, V3, V3], alpha: number) {
    const c = this.ctx
    if (!c || !inside || alpha <= 0.02) return
    const d = this.disc(center, ...axes)
    // Hauptachsen der Ellipse
    const half = (d.xx + d.yy) / 2
    const diff = Math.hypot((d.xx - d.yy) / 2, d.xy)
    const long = Math.sqrt(half + diff)
    const short = Math.sqrt(Math.max(0.2, half - diff))
    const angle = 0.5 * Math.atan2(2 * d.xy, d.xx - d.yy)
    c.save()
    c.clip(inside)
    c.translate(d.x, d.y)
    c.rotate(angle)
    c.scale(long, short)
    const soft = c.createRadialGradient(0, 0, 0, 0, 0, 1)
    // In den Listen ist die Stelle winzig, dort braucht sie mehr Kraft.
    soft.addColorStop(0, withAlpha(this.tones.glow, (this.small ? 1 : 0.95) * alpha))
    soft.addColorStop(this.small ? 0.6 : 0.45, withAlpha(this.tones.glow, (this.small ? 0.95 : 0.78) * alpha))
    soft.addColorStop(this.small ? 0.85 : 0.75, withAlpha(this.tones.glow, 0.32 * alpha))
    soft.addColorStop(1, withAlpha(this.tones.glow, 0))
    c.fillStyle = soft
    c.fillRect(-1, -1, 2, 2)
    c.restore()
  }

  /** Schatten am Boden: waagerechte Striche in einer flachen Ellipse */
  shadow(center: V3, wide: number, deep: number, alpha = 0.4) {
    const c = this.view.flat(center)
    const d = this.disc(center, [wide, 0, 0], [0, 0, deep])
    const w = Math.sqrt(d.xx)
    const h = Math.max(Math.sqrt(d.yy), 1.6 * this.px)
    this.grown(c.x - w, c.y - h)
    this.grown(c.x + w, c.y + h)
    if (!this.ctx) return
    const lines: [Spot, Spot, Spot][] = []
    const count = Math.max(2, Math.round((2 * h) / (1.55 * this.px)))
    for (let k = 0; k < count; k += 1) {
      const y = -1 + (2 * (k + 0.5)) / count
      const reach = w * Math.sqrt(1 - y * y)
      const left = c.x - reach * (0.9 + 0.16 * wobble(k * 5 + 1))
      const right = c.x + reach * (0.9 + 0.16 * wobble(k * 7 + 2))
      lines.push([
        { x: left, y: c.y + y * h },
        { x: c.x, y: c.y + y * h + 0.3 * this.px * wobble(k) },
        { x: right, y: c.y + y * h },
      ])
    }
    this.strokes(lines, this.small ? 0.6 : 0.55, this.tones.ink, alpha)
  }
}

const withAlpha = (color: string, alpha: number) => color.replace(')', ` / ${alpha})`)

/** Hülle um Punkte auf dem Blatt */
function hullOf(points: Spot[]): Spot[] {
  const p = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
  const turn = (o: Spot, a: Spot, b: Spot) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  const half = (list: Spot[]) => {
    const out: Spot[] = []
    for (const q of list) {
      while (out.length > 1 && turn(out[out.length - 2], out[out.length - 1], q) <= 0) out.pop()
      out.push(q)
    }
    out.pop()
    return out
  }
  return [...half(p), ...half(p.reverse())]
}

/** Der äußerste Punkt einer Ellipse in Richtung (nx, ny) */
function support(d: Disc, nx: number, ny: number, grow: Grow, s: number): [number, number] {
  const mx = d.xx * nx + d.xy * ny
  const my = d.xy * nx + d.yy * ny
  const h = Math.sqrt(Math.max(1e-6, nx * mx + ny * my))
  const g = grow(nx, ny, s, h)
  return [d.x + mx / h + nx * g, d.y + my / h + ny * g]
}

/** Kette aus Querschnitten zwischen zwei Punkten, mit zwei Halbmessern je Stelle */
export function tube(
  pen: Pen,
  a: V3,
  b: V3,
  side: V3,
  profile: readonly (readonly [s: number, off: number, deep: number, wide: number])[],
  third: V3,
): Chain {
  return profile.map(([s, off, deep, wide]) =>
    pen.disc(add(from(a, [side, off]), times([b[0] - a[0], b[1] - a[1], b[2] - a[2]], s)), times(side, deep), times(third, wide)),
  )
}
