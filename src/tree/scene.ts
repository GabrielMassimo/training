// Zeichnet den Baum mit WebGL 2 wie einen modernen Holzschnitt: flache, abgestufte Töne, feine braune
// Konturen, weiche Verläufe und ein wenig Papierkorn. Ohne Zusatzbibliothek und ohne Bilddatei.
// Die Form kommt aus src/tree/grow.ts und src/tree/pot.ts, die Farben aus src/walnut.css.
//
// Die Konturen entstehen ohne eigenen Durchgang: Jede Form wird zuerst etwas größer und ein Stück weiter
// hinten in der Farbe der Linie gemalt. So steht eine Linie nur dort, wo dahinter wirklich etwas
// anderes liegt, also um eine Blattwolke herum und nicht um jedes einzelne Blatt.
// Der Hintergrund bleibt durchsichtig: Dahinter liegt das Bild der Terrasse (src/Terrace.tsx). Woher das Licht kommt,
// steht in light.ts, der Schatten auf dem Stein in ground.ts, die Begleiter des Baums in guests.ts.

import { add, clamp01, cross, lookAt, matMul, mul, ortho, perspective, sub, unit, type Vec } from '../body/math.ts'
import type { Daytime } from '../breathing.ts'
import { build, settle, type Program } from '../gl.ts'
import { WOOD_FRAGMENT, WOOD_VERTEX } from './bark.ts'
import { BLOOM_FRAGMENT, BLOOM_VERTEX, bloomMesh } from './blossoms.ts'
import { ballMesh, capMesh, LEAF_FRAGMENT, LEAF_VERTEX, leafMesh, PAD_FRAGMENT, PAD_VERTEX, type LeafShape } from './foliage.ts'
import { VESSEL_VERTEX, vesselFragment } from './ceramics.ts'
import { HEAD } from './glsl.ts'
import { BLUR_FRAGMENT, depthOf, SCREEN_VERTEX, SOFT, SORT_FRAGMENT, STONE_FRAGMENT, STONE_VERTEX } from './ground.ts'
import { padOf, potOf, thickOf, viewOf, type Tree } from './grow.ts'
import { companion, CUP, cupOf, DRIFT, DEW_FRAGMENT, DROPS, FLAKES_FRAGMENT, FLAKES_VERTEX, SPARK_FRAGMENT, SPARK_VERTEX } from './guests.ts'
import { foliageOf } from './leaves.ts'
import { lightAt, mixLight } from './light.ts'
import { BOARD, SOIL, vessel } from './pot.ts'
import { smooth } from './wood.ts'

export interface Season {
  /** Schnee auf Laub, Holz, Moos und Schale, 0 bis 1 */
  snow: number
  /** Wie frisch das Laub ist, 0 bis 1 */
  fresh: number
  /** Anteil der kupfernen Blätter, 0 bis 1 */
  copper: number
  /** Wie viele Glühwürmchen nachts fliegen, 0 bis 1 */
  sparks: number
}

/** Etwas, das durch die Luft schwebt: ein Blatt oder ein Blütenblatt */
export interface Loose {
  at: Vec
  size: number
  /** Richtung der Spitze und der Oberseite */
  axis: Vec
  face: Vec
  kind: 'leaf' | 'petal'
}

export interface View {
  /** Blickrichtung in Grad: um den Baum herum und von oben */
  around: number
  above: number
  /** Worauf die Kamera außerdem schaut (null = auf den ganzen Baum), wie sehr und wie nah, je 0 bis 1 */
  focus: Vec | null
  lean: number
  /** Laufende Zeit in Sekunden, für den Wind */
  seconds: number
  /** Stärke des Windes, 0 = still */
  wind: number
  /** Wie weit der Baum vom alten zum neuen Stand gewachsen ist, 0 bis 1 */
  grown: number
  /** Wie weit sich die neuen Blätter und danach die neuen Blüten entfaltet haben, 0 bis 1 */
  leaves: number
  blooms: number
  /** Wie sehr der neue Trieb und die neue Blüte beim Wachsen hervortreten, 0 bis 1 */
  shine: number
  /** Wie weit das Licht vom alten zum neuen gewechselt hat, 0 bis 1 */
  dusk: number
  /** Wie tief der neue Trieb seinen Ast gerade drückt */
  weight: number
  loose: Loose[]
}

export interface Scene {
  /** Setzt einen anderen Baum ein */
  plant: (tree: Tree) => void
  season: (season: Season) => void
  /** Stellt auf das Licht einer anderen Tageszeit um. Wie weit der Wechsel ist, steht in `View.dusk`. */
  relight: (daytime: Daytime) => void
  draw: (view: View) => void
  /** Zeichnet ab jetzt gröber, für Geräte, die sonst nicht mitkommen. false = gröber geht es nicht */
  coarser: () => boolean
  /** Wie viele Dreiecke ein Bild gerade hat */
  triangles: () => number
  dispose: () => void
}

/** Bildpunkte je CSS-Pixel. Kommt das Gerät nicht mit, werden es weniger. */
const RATIOS = [3, 2, 1.5]
const SHADOW = 1024
/** So breit oder hoch wird die Leinwand höchstens, in Bildpunkten. */
const MOST_PIXELS = 2400
/** Öffnung der Kamera in Grad. Ein enger Blick wirkt flächig wie ein Druck. */
const FOV = 20
const NEAR = 0.6
const FAR = 14
/** Wo die Fläche des Steins vorn und hinten endet, in Punkten vom unteren Rand des Felds. Passt zu .wn-ter-stone in src/walnut.css. */
const LEDGE: [number, number] = [16, 79.5]
/** So viele Punkte bleibt das Brett mindestens hinter der vorderen Kante. */
const BEHIND = 4
/** So viele Glühwürmchen gibt es höchstens. */
const SPARKS = 7
/** Höchstens so viele Teile schweben gleichzeitig. */
export const MOST_LOOSE = 18
/** Bis zu so vielen Trieben sind die Blätter im Bild groß genug für die feine und danach für die mittlere Form. */
const FINE_LEAVES = 34
const GOOD_LEAVES = 130

const EDGES_FRAGMENT = /* glsl */ `${HEAD}
in vec2 vAt;
out vec4 color;
void main() {
  float side = smoothstep(0.0, 0.06, vAt.x) * fade(1.0, 0.94, vAt.x);
  color = vec4(side * smoothstep(0.0, 0.04, vAt.y) * fade(1.0, 0.965, vAt.y));
}`

const CAST_FRAGMENT = `${HEAD}
void main() {}`
/** Dieselbe Form für das Schattenbild. Dort wird das Licht nicht gefragt, es entsteht ja gerade erst. */
const cast = (vertex: string) => vertex.replace(HEAD, `${HEAD}#define CAST\n`)

/**
 * Bereitet alles zum Zeichnen vor. Liefert null, wenn das Gerät kein WebGL 2 kann oder der Baum inzwischen
 * nicht mehr gebraucht wird (`wanted`).
 */
export async function createScene(canvas: HTMLCanvasElement, wanted = () => true): Promise<Scene | null> {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'low-power' })
  if (!gl) return null

  const wood = build(gl, WOOD_VERTEX, WOOD_FRAGMENT)
  const leaf = build(gl, LEAF_VERTEX, LEAF_FRAGMENT)
  const pad = build(gl, PAD_VERTEX, PAD_FRAGMENT)
  const flower = build(gl, BLOOM_VERTEX, BLOOM_FRAGMENT)
  const [pot, board, turf] = (['CLAY', 'BOARD', 'MOSS'] as const).map((part) => build(gl, VESSEL_VERTEX, vesselFragment(part)))
  const sort = build(gl, SCREEN_VERTEX, SORT_FRAGMENT)
  const blur = build(gl, SCREEN_VERTEX, BLUR_FRAGMENT)
  const stone = build(gl, STONE_VERTEX, STONE_FRAGMENT)
  const flakes = build(gl, FLAKES_VERTEX, FLAKES_FRAGMENT)
  const dew = build(gl, LEAF_VERTEX.replace(HEAD, `${HEAD}#define DEW\n`), DEW_FRAGMENT)
  const spark = build(gl, SPARK_VERTEX, SPARK_FRAGMENT)
  const edges = build(gl, SCREEN_VERTEX, EDGES_FRAGMENT)
  const castWood = build(gl, cast(WOOD_VERTEX), CAST_FRAGMENT)
  const castLeaf = build(gl, cast(LEAF_VERTEX), CAST_FRAGMENT)
  const castPad = build(gl, cast(PAD_VERTEX), CAST_FRAGMENT)
  const castPot = build(gl, cast(VESSEL_VERTEX), CAST_FRAGMENT)
  const programs = [wood, leaf, pad, flower, pot, board, turf, sort, blur, stone, flakes, dew, spark, edges, castWood, castLeaf, castPad, castPot]
  if (!(await settle(gl, programs, wanted))) return null

  const buffers: WebGLBuffer[] = []
  const newBuffer = () => {
    const b = gl.createBuffer()
    buffers.push(b)
    return b
  }
  const fill = (target: number, b: WebGLBuffer, data: ArrayBufferView, use: number = gl.STATIC_DRAW) => {
    gl.bindBuffer(target, b)
    gl.bufferData(target, data, use)
  }
  /** Legt fest, wo ein Punktwert steht. `each` = einer je Blatt statt einer je Punkt */
  const attribute = (at: number, b: WebGLBuffer, size: number, kind: number, stride = 0, offset = 0, each = false) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, b)
    gl.enableVertexAttribArray(at)
    gl.vertexAttribPointer(at, size, kind, kind !== gl.FLOAT, stride, offset)
    gl.vertexAttribDivisor(at, each ? 1 : 0)
  }
  const arrays: WebGLVertexArrayObject[] = []
  const newArray = () => {
    const a = gl.createVertexArray()
    arrays.push(a)
    gl.bindVertexArray(a)
    return a
  }

  // Schale, Brett und Moos, dazu die kleine Pflanze daneben
  const vesselForm = vessel()
  const cupForm = companion()
  const [vesselArray, cupArray] = [vesselForm, cupForm].map((form) => {
    const array = newArray()
    const points = newBuffer()
    fill(gl.ARRAY_BUFFER, points, form.points)
    attribute(0, points, 3, gl.FLOAT, 28, 0)
    attribute(1, points, 3, gl.FLOAT, 28, 12)
    attribute(2, points, 1, gl.FLOAT, 28, 24)
    fill(gl.ELEMENT_ARRAY_BUFFER, newBuffer(), form.index)
    return array
  })

  // Holz
  const woodData = { from: newBuffer(), spot: newBuffer(), normal: newBuffer(), skin: newBuffer(), look: newBuffer(), index: newBuffer() }
  const woodArray = newArray()
  attribute(0, woodData.from, 3, gl.FLOAT)
  attribute(1, woodData.spot, 3, gl.FLOAT)
  attribute(2, woodData.normal, 4, gl.BYTE)
  attribute(3, woodData.skin, 4, gl.FLOAT)
  attribute(4, woodData.look, 4, gl.UNSIGNED_BYTE)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, woodData.index)

  // Blätter: eine feine Form für junge Pflanzen und zwei einfachere für den älteren Baum
  const leafData = { from: newBuffer(), spot: newBuffer(), turn: newBuffer(), look: newBuffer() }
  const looseData = { spot: newBuffer(), turn: newBuffer(), look: newBuffer() }
  const leafArray = (shape: LeafShape | 'dew', data: { from?: WebGLBuffer; spot: WebGLBuffer; turn: WebGLBuffer; look: WebGLBuffer }) => {
    const mesh = shape === 'dew' ? { points: new Float32Array(DROPS), index: new Uint16Array(0) } : leafMesh(shape)
    const array = newArray()
    const points = newBuffer()
    fill(gl.ARRAY_BUFFER, points, mesh.points)
    attribute(0, points, 3, gl.FLOAT)
    attribute(1, data.from ?? data.spot, 4, gl.FLOAT, 0, 0, true)
    attribute(2, data.spot, 4, gl.FLOAT, 0, 0, true)
    attribute(3, data.turn, 4, gl.BYTE, 12, 0, true)
    attribute(4, data.turn, 4, gl.BYTE, 12, 4, true)
    attribute(5, data.turn, 4, gl.BYTE, 12, 8, true)
    attribute(6, data.look, 4, gl.UNSIGNED_BYTE, 0, 0, true)
    fill(gl.ELEMENT_ARRAY_BUFFER, newBuffer(), mesh.index)
    return { array, count: mesh.index.length }
  }
  const fine = leafArray('fine', leafData)
  const good = leafArray('good', leafData)
  const plain = leafArray('plain', leafData)
  const drops = leafArray('dew', leafData)
  const looseLeaf = leafArray('fine', looseData)
  const loosePetal = leafArray('petal', looseData)

  const padData = { from: newBuffer(), spot: newBuffer(), turn: newBuffer() }
  const [ball, cap] = [ballMesh(), capMesh()].map((mesh) => {
    const array = newArray()
    const points = newBuffer()
    fill(gl.ARRAY_BUFFER, points, mesh.points)
    attribute(0, points, 3, gl.FLOAT)
    attribute(1, padData.from, 4, gl.FLOAT, 0, 0, true)
    attribute(2, padData.spot, 4, gl.FLOAT, 0, 0, true)
    attribute(3, padData.turn, 4, gl.BYTE, 0, 0, true)
    fill(gl.ELEMENT_ARRAY_BUFFER, newBuffer(), mesh.index)
    return { array, count: mesh.index.length }
  })

  const bloomData = { from: newBuffer(), spot: newBuffer(), turn: newBuffer(), open: newBuffer() }
  const [fineBloom, plainBloom] = [false, true].map((plain) => {
    const mesh = bloomMesh(plain)
    const array = newArray()
    const points = newBuffer()
    fill(gl.ARRAY_BUFFER, points, mesh.points)
    attribute(0, points, 4, gl.FLOAT)
    attribute(1, bloomData.from, 4, gl.FLOAT, 0, 0, true)
    attribute(2, bloomData.spot, 4, gl.FLOAT, 0, 0, true)
    attribute(3, bloomData.turn, 4, gl.BYTE, 0, 0, true)
    attribute(4, bloomData.open, 4, gl.UNSIGNED_BYTE, 0, 0, true)
    fill(gl.ELEMENT_ARRAY_BUFFER, newBuffer(), mesh.index)
    return { array, count: mesh.index.length }
  })
  const nothing = newArray()
  gl.bindVertexArray(null)

  // Der Schatten: ein Bild aus der Sicht des Lichts, in dem nur die Entfernung steht
  const shadowMap = gl.createTexture()
  gl.activeTexture(gl.TEXTURE0)
  gl.bindTexture(gl.TEXTURE_2D, shadowMap)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW, SHADOW, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null)
  for (const name of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, name, gl.LINEAR)
  for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE)
  const shadow = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadow)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowMap, 0)
  gl.drawBuffers([gl.NONE])

  // Der weiche Schatten auf dem Stein: zwei kleine Bilder, die einander abwechselnd verwischen
  const [softA, softB] = [0, 1].map(() => {
    const image = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, image)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, SOFT, SOFT, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    for (const name of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, name, gl.LINEAR)
    for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE)
    const target = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, target)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, image, 0)
    return { image, target }
  })

  // Das Licht, von dem und zu dem es gerade wechselt, und das, was man sieht
  let light = lightAt(canvas, 'day')
  let [lightFrom, lightTo] = [light, light]

  let now: { tree: Tree; n: number; from: number } | null = null
  let season: Season = { snow: 0, fresh: 0, copper: 0, sparks: 0 }
  let grade = 0
  let drawn = 0

  return {
    plant(tree) {
      const { form, before } = tree
      gl.bindVertexArray(null)
      fill(gl.ARRAY_BUFFER, woodData.from, before?.woodSpot ?? form.woodSpot)
      fill(gl.ARRAY_BUFFER, woodData.spot, form.woodSpot)
      fill(gl.ARRAY_BUFFER, woodData.normal, form.woodNormal)
      fill(gl.ARRAY_BUFFER, woodData.skin, form.woodSkin)
      fill(gl.ARRAY_BUFFER, woodData.look, form.woodLook)
      gl.bindVertexArray(woodArray)
      fill(gl.ELEMENT_ARRAY_BUFFER, woodData.index, form.woodIndex)
      gl.bindVertexArray(null)
      fill(gl.ARRAY_BUFFER, leafData.from, before?.leafSpot ?? form.leafSpot)
      fill(gl.ARRAY_BUFFER, leafData.spot, form.leafSpot)
      fill(gl.ARRAY_BUFFER, leafData.turn, form.leafTurn)
      fill(gl.ARRAY_BUFFER, leafData.look, form.leafLook)
      fill(gl.ARRAY_BUFFER, padData.from, before?.padSpot ?? form.padSpot)
      fill(gl.ARRAY_BUFFER, padData.spot, form.padSpot)
      fill(gl.ARRAY_BUFFER, padData.turn, form.padTurn)
      fill(gl.ARRAY_BUFFER, bloomData.from, before?.bloomSpot ?? form.bloomSpot)
      fill(gl.ARRAY_BUFFER, bloomData.spot, form.bloomSpot)
      fill(gl.ARRAY_BUFFER, bloomData.turn, form.bloomTurn)
      fill(gl.ARRAY_BUFFER, bloomData.open, form.bloomOpen)
      now = { tree, n: tree.shoots, from: tree.shootsBefore }
    },
    season(next) {
      season = next
    },
    relight(daytime) {
      lightFrom = light
      lightTo = lightAt(canvas, daytime)
    },
    coarser() {
      if (grade === RATIOS.length - 1) return false
      grade++
      return true
    },
    triangles: () => drawn,
    draw(view) {
      const ratio = Math.min(RATIOS[grade], Math.max(2, window.devicePixelRatio || 1))
      // Die Obergrenze schützt davor, dass eine Leinwand ohne Maße aus dem CSS endlos wächst.
      const w = Math.min(MOST_PIXELS, Math.round(canvas.clientWidth * ratio))
      const h = Math.min(MOST_PIXELS, Math.round(canvas.clientHeight * ratio))
      if (!now || w === 0 || h === 0 || gl.isContextLost()) return
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      if (light !== lightTo) light = mixLight(lightFrom, lightTo, view.dusk)
      const { tones, lamp: where } = light
      const { form } = now.tree
      const n = now.from + (now.n - now.from) * view.grown
      const potSize = potOf(n)
      const cloud = clamp01((n - 4) / 10)
      const dense = clamp01((n - 12) / 45)
      const leaves = form.leafSpot.length / 4
      const pads = n > 11 ? form.padSpot.length / 4 : 0
      const blooms = form.bloomSpot.length / 4

      // Die Kamera zeigt immer den ganzen Baum. Beim Wachsen neigt sie sich zum neuen Trieb.
      const a = (view.around * Math.PI) / 180
      const b = (view.above * Math.PI) / 180
      const shape = w / h
      const low = -BOARD.high * potSize
      const top = now.tree.topBefore + (now.tree.top - now.tree.topBefore) * view.grown
      const opened = Math.tan((FOV * Math.PI) / 360)
      // Schräg und von der Seite kommt eine Ecke des Bretts auf einen zu und nimmt mehr Breite ein.
      const nearest = (BOARD.wide * Math.abs(Math.sin(a)) + BOARD.deep * Math.abs(Math.cos(a))) * potSize
      const broad = (BOARD.wide * Math.abs(Math.cos(a)) + BOARD.deep * Math.abs(Math.sin(a))) * potSize
      const tallAt = (middleAt: number) =>
        Math.max(viewOf(n), (top - low) / (middleAt + 0.45), (broad * 2 + 0.06) / shape, (viewOf(n) * (1.24 + 0.09 * clamp01((n - 150) / 500))) / shape)
      // Junge Pflanzen sind niedrig. Sie rücken höher ins Bild, damit nicht alles am unteren Rand steht. Die vorderste
      // Ecke des Bretts bleibt dabei immer hinter der Kante des Steins, notfalls rückt alles ein Stück höher.
      const lowest = ((LEDGE[0] + BEHIND) * 2 * ratio) / h - 1
      let middleAt = 0.402
      for (let i = 0; i < 2; i++) {
        const need = (lowest * (0.5 - (opened * nearest * Math.cos(b)) / tallAt(middleAt)) + (nearest * Math.sin(b)) / tallAt(middleAt)) / -(Math.cos(b) + lowest * opened * Math.sin(b))
        middleAt = Math.min(0.402, need)
      }
      const tall = tallAt(middleAt)
      const close = view.focus ? view.lean : 0
      const rest: Vec = [0, low + tall * middleAt, 0]
      // Eine junge Pflanze ist ohnehin groß im Bild. An den alten Baum rückt die Kamera etwas heran, er bleibt aber ganz zu sehen.
      const near = clamp01((n - 20) / 90)
      const lean = close * (0.1 + 0.2 * near)
      const way = view.focus ? sub(view.focus, rest) : rest
      const target = view.focus ? add(rest, [way[0] * lean, way[1] * lean * 0.25, way[2] * lean]) : rest
      const zoom = 1 - close * 0.1 * near
      const distance = (tall * zoom) / 2 / opened
      const back: Vec = [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)]
      const eye = add(target, mul(back, distance))
      const camera = matMul(perspective(FOV, shape, NEAR, FAR), lookAt(eye, target))
      // Das Licht steht fest, egal wie der Baum gedreht ist.
      const right: Vec = [Math.cos(a), 0, -Math.sin(a)]
      const front: Vec = [Math.sin(a), 0, Math.cos(a)]
      const toWorld = ([x, y, z]: Vec) => unit(add(add(mul(right, x), mul(front, z)), [0, y, 0]))
      const sun = toWorld(where.sun)
      const beam = toWorld(where.beam)
      const rim = toWorld(where.rim)
      const middle: Vec = [0, tall * 0.4, 0]
      const lamp = matMul(ortho(tall * 0.78, 0.5, 6.5), lookAt(add(middle, mul(beam, 3.5)), middle))
      const melt = (thickOf(n) * 1.25) / potSize + 0.03
      const noble = clamp01(Math.log(n / 6) / Math.log(365 / 6))
      // Die kleine Pflanze steht fest neben dem Brett, egal wie der Baum gedreht ist.
      const cupSize = cupOf(n) * potSize
      // Im Winter rückt es so weit nach außen, dass es ganz auf dem Schnee steht. Auf schmalen Displays bleibt es im Bild.
      const point = (tall * ratio) / h
      const outside = Math.max(-w / ratio / 2 + 3 + (0.09 * cupSize) / point, -DRIFT - 9 - (0.046 * cupSize) / point) * point
      const cupX = season.snow > 0 ? Math.min(CUP.x * potSize, outside) : CUP.x * potSize
      const cupAt = add(add(mul(right, cupX), mul(front, CUP.z * potSize)), [0, low, 0])

      const share = (p: Program, matrix: Float32Array) => {
        gl.useProgram(p.program)
        gl.uniformMatrix4fv(p.at('uView'), false, matrix)
        gl.uniform3fv(p.at('uEye'), eye)
        gl.uniform2f(p.at('uScreen'), w, h)
        gl.uniform1f(p.at('uTime'), view.seconds)
        gl.uniform1f(p.at('uWind'), view.wind)
        gl.uniform1f(p.at('uGrown'), view.grown)
        gl.uniform1f(p.at('uLeaves'), view.leaves)
        gl.uniform1f(p.at('uBlooms'), view.blooms)
        gl.uniform1f(p.at('uShine'), view.shine)
        gl.uniform1f(p.at('uCloud'), cloud)
        gl.uniform1f(p.at('uDense'), dense)
        gl.uniform1f(p.at('uFoot'), (SOIL.y + SOIL.dome - 0.02) * potSize)
        gl.uniform1f(p.at('uPot'), potSize)
        gl.uniform4f(p.at('uWeight'), ...(view.focus ?? [0, 0, 0]), view.weight)
        gl.uniform1i(p.at('uShadow'), 0)
        gl.uniformMatrix4fv(p.at('uLamp'), false, lamp)
        gl.uniform3fv(p.at('uSun'), sun)
        gl.uniform4f(p.at('uRim'), ...rim, where.edge)
        gl.uniform3fv(p.at('uRimTone'), tones.rim)
        gl.uniform1f(p.at('uPx'), ratio)
        gl.uniform3fv(p.at('uPaper'), tones.paper)
        gl.uniform3fv(p.at('uInk'), tones.ink)
        gl.uniform3fv(p.at('uSnowTone'), tones.snow)
        gl.uniform3fv(p.at('uFrost'), tones.frost)
        gl.uniform1f(p.at('uSnow'), season.snow)
        gl.uniform1f(p.at('uLine'), 0)
        gl.uniform1f(p.at('uBack'), 0)
      }
      const leafForm = now.n > GOOD_LEAVES ? plain : now.n > FINE_LEAVES ? good : fine
      const bloomForm = now.n > GOOD_LEAVES ? plainBloom : fineBloom
      drawn = 0
      const drawWood = () => {
        gl.bindVertexArray(woodArray)
        gl.drawElements(gl.TRIANGLES, form.woodIndex.length, gl.UNSIGNED_INT, 0)
        drawn += form.woodIndex.length / 3
      }
      const drawMany = (array: WebGLVertexArrayObject, corners: number, count: number) => {
        if (count === 0) return
        gl.bindVertexArray(array)
        gl.drawElementsInstanced(gl.TRIANGLES, corners, gl.UNSIGNED_SHORT, 0, count)
        drawn += (corners / 3) * count
      }
      const drawVessel = (p: Program, ...parts: (keyof typeof vesselForm.parts)[]) => {
        gl.uniform3f(p.at('uShift'), 0, 0, 0)
        gl.uniform2f(p.at('uTurn'), 1, 0)
        gl.bindVertexArray(vesselArray)
        for (const part of parts) {
          const [first, corners] = vesselForm.parts[part]
          if (part === 'snow' && season.snow === 0) continue
          gl.drawElements(gl.TRIANGLES, corners, gl.UNSIGNED_SHORT, first * 2)
          drawn += corners / 3
        }
      }
      const drawCup = (p: Program, thick = 0) => {
        if (cupSize === 0) return
        gl.uniform1f(p.at('uPot'), cupSize)
        gl.uniform3fv(p.at('uShift'), cupAt)
        gl.uniform2f(p.at('uTurn'), Math.cos(a), Math.sin(a))
        // Solange es klein ist, bekommt es nur eine feine Linie, sonst wäre es bloß ein dunkler Punkt.
        if (thick > 0) gl.uniform1f(p.at('uLine'), thick * Math.min(1, cupOf(n) * 1.8))
        gl.bindVertexArray(cupArray)
        gl.drawElements(gl.TRIANGLES, cupForm.index.length, gl.UNSIGNED_SHORT, 0)
        drawn += cupForm.index.length / 3
      }

      gl.enable(gl.DEPTH_TEST)
      gl.depthMask(true)
      gl.disable(gl.BLEND)
      gl.disable(gl.CULL_FACE)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, null)
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadow)
      gl.viewport(0, 0, SHADOW, SHADOW)
      gl.clear(gl.DEPTH_BUFFER_BIT)
      share(castWood, lamp)
      drawWood()
      share(castLeaf, lamp)
      drawMany(leafForm.array, leafForm.count, leaves)
      // Im alten Baum werfen die vielen Blätter genug Schatten, die Polster braucht es dafür nicht.
      if (now.n <= GOOD_LEAVES) {
        share(castPad, lamp)
        drawMany(ball.array, ball.count, pads)
      }
      share(castPot, lamp)
      drawVessel(castPot, 'clay', 'board')
      drawCup(castPot)

      // Daraus der weiche Schatten auf dem Stein, aber nur für das Stück, das im Bild zu sehen ist
      const up = cross(back, right)
      const reach = opened
      const ends = [0, 1, 2, 3].map((i) => {
        const ray = add(sub(mul(right, (i & 1 ? 1 : -1) * reach * shape), back), mul(up, ((LEDGE[i >> 1] * 2 * ratio) / h - 1) * reach))
        const spot = add(eye, mul(ray, (low - eye[1]) / Math.min(ray[1], -0.02)))
        return [0, 1].map((r) => ((lamp[r] * spot[0] + lamp[4 + r] * spot[1] + lamp[8 + r] * spot[2] + lamp[12 + r]) * 0.5 + 0.5) * SOFT)
      })
      const [x0, y0] = [0, 1].map((r) => Math.max(0, Math.floor(Math.min(...ends.map((e) => e[r]))) - 8))
      const [x1, y1] = [0, 1].map((r) => Math.min(SOFT, Math.ceil(Math.max(...ends.map((e) => e[r]))) + 8))
      gl.disable(gl.DEPTH_TEST)
      gl.enable(gl.SCISSOR_TEST)
      gl.scissor(x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0))
      gl.viewport(0, 0, SOFT, SOFT)
      gl.bindVertexArray(nothing)
      gl.bindFramebuffer(gl.FRAMEBUFFER, softA.target)
      gl.bindTexture(gl.TEXTURE_2D, shadowMap)
      gl.useProgram(sort.program)
      gl.uniform1i(sort.at('uShadow'), 0)
      gl.uniform3fv(sort.at('uStone'), depthOf(lamp, low))
      gl.uniform2f(sort.at('uSteps'), (0.17 * potSize) / beam[1] / 6, (0.17 * potSize + tall * 0.22) / beam[1] / 6)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.useProgram(blur.program)
      gl.uniform1i(blur.at('uImage'), 0)
      for (const [from, to, x, y] of [
        [softA, softB, 1, 0],
        [softB, softA, 0, 1],
      ] as const) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, to.target)
        gl.bindTexture(gl.TEXTURE_2D, from.image)
        gl.uniform2f(blur.at('uWay'), x / SOFT, y / SOFT)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
      }
      gl.disable(gl.SCISSOR_TEST)
      gl.enable(gl.DEPTH_TEST)

      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(0, 0, w, h)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)

      // Der Schatten liegt hinter allem.
      gl.depthMask(false)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      gl.bindVertexArray(nothing)
      share(stone, camera)
      gl.bindTexture(gl.TEXTURE_2D, softA.image)
      gl.uniform1i(stone.at('uImage'), 0)
      gl.uniform1f(stone.at('uLow'), -BOARD.high)
      gl.uniform2f(stone.at('uBoardSize'), BOARD.wide, BOARD.deep)
      gl.uniform2f(stone.at('uLedge'), ...LEDGE)
      gl.uniform3fv(stone.at('uShade'), tones.shade)
      gl.uniform3fv(stone.at('uSnowShade'), tones.snowShade)
      gl.uniform1f(stone.at('uCrown'), 0.25 + 0.75 * smooth(4, 22, n))
      gl.uniform1f(stone.at('uDeep'), where.shade)
      gl.uniform3f(stone.at('uCup'), cupAt[0], cupAt[2], 0.046 * cupSize)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      gl.disable(gl.BLEND)
      gl.depthMask(true)
      gl.bindTexture(gl.TEXTURE_2D, shadowMap)

      // Das Gras geht mit den Jahreszeiten: hell im Frühling, kupfern im Herbst, strohig im Winter.
      const dry = Math.max(season.copper, season.snow * 0.8)
      const grass = [0, 1, 2].flatMap((i) => [0, 1, 2].map((c) => tones.leaf[(i + 1) * 3 + c] + (tones.copper[i * 3 + c] - tones.leaf[(i + 1) * 3 + c]) * dry * 0.8))

      const line = ratio
      const useVessel = (p: Program, thick = 0) => {
        share(p, camera)
        gl.uniform1f(p.at('uLine'), thick)
        gl.uniform3fv(p.at('uPotTone'), tones.pot)
        gl.uniform3fv(p.at('uGlaze'), tones.glaze)
        gl.uniform3fv(p.at('uGold'), tones.gold)
        gl.uniform3fv(p.at('uBoard'), tones.board)
        gl.uniform3fv(p.at('uMossTone'), tones.moss)
        gl.uniform3fv(p.at('uSoil'), tones.soil)
        gl.uniform3fv(p.at('uGrass'), grass)
        gl.uniform1f(p.at('uNoble'), noble)
        gl.uniform1f(p.at('uMoss'), 0.45 + 0.55 * smooth(0, 70, n))
        gl.uniform1f(p.at('uMelt'), melt)
      }
      gl.enable(gl.CULL_FACE)
      for (const outline of [true, false]) {
        gl.cullFace(outline ? gl.FRONT : gl.BACK)
        if (outline) {
          // Moos ist weich und bekommt keine Linie.
          useVessel(pot, line * 0.85)
          drawVessel(pot, 'clay', 'board', 'snow')
          drawCup(pot, line * 0.85)
        } else {
          useVessel(pot)
          drawVessel(pot, 'clay')
          useVessel(board)
          drawVessel(board, 'board')
          drawCup(board)
          // Der Schnee kommt vor dem Moos: Was er verdeckt, muss dann niemand mehr ausrechnen.
          useVessel(turf)
          drawVessel(turf, 'snow', 'moss')
        }
        share(wood, camera)
        gl.uniform1f(wood.at('uLine'), outline ? line * 0.9 : 0)
        gl.uniform3fv(wood.at('uBark'), tones.bark)
        gl.uniform3fv(wood.at('uDead'), tones.dead)
        gl.uniform1f(wood.at('uScale'), h / tall / ratio)
        gl.uniform3fv(wood.at('uStem'), tones.stem)
        gl.uniform1f(wood.at('uYouth'), clamp01(1.15 - n / 22))
        drawWood()
      }
      gl.disable(gl.CULL_FACE)

      // Im Frühling ist alles Laub so hell wie sonst nur das neueste.
      const leafColors = tones.leaf.map((v, i) => v + (tones.young[i] - v) * season.fresh * 0.62)
      if (pads > 0) {
        share(pad, camera)
        gl.uniform3fv(pad.at('uLeaf'), leafColors)
        gl.uniform3fv(pad.at('uCopper'), tones.copper)
        gl.uniform1f(pad.at('uCopperShare'), season.copper)
        gl.uniform1f(pad.at('uCap'), 0)
        drawMany(ball.array, ball.count, pads)
        if (season.snow > 0) {
          const { tuftSize, around, leafSize } = foliageOf(n)
          const hood = smooth(80, 24, n)
          const lies = smooth(13, 26, n)
          gl.uniform1f(pad.at('uHood'), hood)
          gl.uniform1f(pad.at('uCap'), ((tuftSize * around + leafSize * (0.52 + 0.14 * clamp01((n - 20) / 60))) / padOf(n, tuftSize)) * (1 - 0.1 * hood) * lies)
          gl.uniform1f(pad.at('uCapLift'), leafSize * (0.36 - 0.16 * hood + 0.2 * clamp01((n - 60) / 200)) * lies)
          gl.uniform1f(pad.at('uLine'), line * 0.9)
          gl.uniform1f(pad.at('uBack'), 0.04)
          drawMany(cap.array, cap.count, pads)
          gl.uniform1f(pad.at('uLine'), 0)
          drawMany(cap.array, cap.count, pads)
        }
      }
      const useLeaf = () => {
        share(leaf, camera)
        gl.uniform3fv(leaf.at('uLeaf'), leafColors)
        gl.uniform3fv(leaf.at('uYoung'), tones.young)
        gl.uniform3fv(leaf.at('uCopper'), tones.copper)
        gl.uniform3fv(leaf.at('uStem'), tones.stem)
        gl.uniform1f(leaf.at('uCopperShare'), season.copper)
        gl.uniform1f(leaf.at('uVeins'), clamp01(1.2 - n / 26))
        gl.uniform1f(leaf.at('uAge'), n - Math.ceil(now!.n))
        gl.uniform1f(leaf.at('uAlone'), clamp01((150 - n) / 120))
        gl.uniform4f(leaf.at('uTint'), 0, 0, 0, 0)
        gl.uniform1f(leaf.at('uPetal'), 0)
      }
      useLeaf()
      gl.uniform1f(leaf.at('uLine'), line * 0.95)
      gl.uniform1f(leaf.at('uBack'), 0.011 + 0.029 * clamp01((n - 30) / 170))
      drawMany(leafForm.array, leafForm.count, leaves)
      gl.uniform1f(leaf.at('uLine'), 0)
      drawMany(leafForm.array, leafForm.count, leaves)

      if (blooms > 0) {
        share(flower, camera)
        gl.uniform3fv(flower.at('uBloom'), tones.bloom)
        gl.uniform3fv(flower.at('uBloomDeep'), tones.bloomDeep)
        gl.uniform3fv(flower.at('uBloomCore'), tones.bloomCore)
        gl.uniform3fv(flower.at('uStem'), tones.stem)
        gl.uniform1f(flower.at('uVeins'), 1 - clamp01((n - 60) / 60))
        gl.uniform1f(flower.at('uLine'), line * 0.9)
        gl.uniform1f(flower.at('uBack'), 0.006)
        drawMany(bloomForm.array, bloomForm.count, blooms)
        gl.uniform1f(flower.at('uLine'), 0)
        drawMany(bloomForm.array, bloomForm.count, blooms)
      }

      if (view.loose.length > 0) {
        for (const kind of ['petal', 'leaf'] as const) {
          const some = view.loose.filter((l) => l.kind === kind).slice(0, MOST_LOOSE)
          if (some.length === 0) continue
          gl.bindVertexArray(null)
          fill(gl.ARRAY_BUFFER, looseData.spot, new Float32Array(some.flatMap((l) => [...l.at, l.size])), gl.DYNAMIC_DRAW)
          fill(
            gl.ARRAY_BUFFER,
            looseData.turn,
            new Int8Array(some.flatMap((l) => [...l.axis.map((v) => v * 127), 40, ...l.face.map((v) => v * 127), 0, ...sun.map((v) => v * 127), -127])),
            gl.DYNAMIC_DRAW,
          )
          fill(gl.ARRAY_BUFFER, looseData.look, new Uint8Array(some.flatMap(() => [255, 120, kind === 'petal' ? 235 : 140, 255])), gl.DYNAMIC_DRAW)
          useLeaf()
          gl.uniform1f(leaf.at('uWind'), 0)
          gl.uniform4f(leaf.at('uWeight'), 0, 0, 0, 0)
          gl.uniform1f(leaf.at('uSnow'), 0)
          gl.uniform1f(leaf.at('uCloud'), 0)
          const form = kind === 'petal' ? loosePetal : looseLeaf
          if (kind === 'petal') {
            gl.uniform1f(leaf.at('uPetal'), 1)
            gl.uniform4f(leaf.at('uTint'), ...(tones.bloom as Vec), 1)
            gl.uniform1f(leaf.at('uVeins'), 0)
          }
          gl.uniform1f(leaf.at('uLine'), line * 0.7)
          gl.uniform1f(leaf.at('uBack'), 0.004)
          drawMany(form.array, form.count, some.length)
          gl.uniform1f(leaf.at('uLine'), 0)
          drawMany(form.array, form.count, some.length)
        }
      }

      if (season.snow > 0 && view.wind > 0) {
        gl.enable(gl.BLEND)
        gl.depthMask(false)
        share(flakes, camera)
        gl.uniform1f(flakes.at('uTall'), tall)
        gl.bindVertexArray(nothing)
        gl.drawArrays(gl.POINTS, 0, 16)
        gl.depthMask(true)
        gl.disable(gl.BLEND)
      }
      gl.enable(gl.BLEND)
      gl.depthMask(false)
      if (where.dew > 0 && season.snow === 0) {
        share(dew, camera)
        // Je mehr Blätter, desto weniger davon tragen einen Tropfen.
        gl.uniform3f(dew.at('uDew'), where.dew, 0.1 + 0.6 * Math.min(1, 4 / n) ** 0.7, h / tall)
        gl.uniform1f(dew.at('uAlone'), clamp01((150 - n) / 120))
        gl.bindVertexArray(drops.array)
        gl.drawArraysInstanced(gl.POINTS, 0, now.n > FINE_LEAVES ? 1 : DROPS.length / 3, leaves)
      }
      if (where.dark * season.sparks > 0 && view.wind > 0) {
        share(spark, camera)
        gl.uniform2f(spark.at('uTurn'), Math.cos(a), Math.sin(a))
        gl.uniform1f(spark.at('uTall'), tall)
        gl.uniform1f(spark.at('uMany'), SPARKS * where.dark * season.sparks)
        gl.uniform3fv(spark.at('uSpark'), tones.spark)
        gl.bindVertexArray(nothing)
        gl.drawArrays(gl.POINTS, 0, SPARKS)
      }
      // Ragt beim Heranfahren etwas über das Feld hinaus, läuft es am Rand weich aus.
      gl.disable(gl.DEPTH_TEST)
      gl.blendFunc(gl.ZERO, gl.SRC_ALPHA)
      gl.useProgram(edges.program)
      gl.bindVertexArray(nothing)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.depthMask(true)
      gl.disable(gl.BLEND)
      gl.bindVertexArray(null)
    },
    dispose() {
      for (const p of programs) gl.deleteProgram(p.program)
      for (const b of buffers) gl.deleteBuffer(b)
      for (const a of arrays) gl.deleteVertexArray(a)
      for (const image of [shadowMap, softA.image, softB.image]) gl.deleteTexture(image)
      for (const target of [shadow, softA.target, softB.target]) gl.deleteFramebuffer(target)
      // Den Speicher der Grafikeinheit erst freigeben, wenn das Feld wirklich weg ist.
      window.setTimeout(() => {
        if (!canvas.isConnected) gl.getExtension('WEBGL_lose_context')?.loseContext()
      })
    },
  }
}
