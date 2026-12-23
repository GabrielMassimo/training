// Zeichnet den 3D-Körper mit WebGL 2, so als wäre jedes Bild mit dem Bleistift gezeichnet:
// Umriss, Schraffur für die Schatten, Papierkorn. Farbig ist nur die gedehnte Stelle.
// Die Striche haften am Körper und drehen sich mit ihm, sonst liefe er durch ein stehendes Muster.
// Ohne Zusatzbibliothek. Das Netz kommt aus src/body/koerper.bin, seine Form in den Haltungen einer
// Übung aus src/body/haltung-….bin (beides baut scripts/make-body.mjs), die Bewegung aus
// src/body/motions.ts. Die Farben liest die Szene aus src/walnut.css.

import { JOINT, BONES, type Body, type Bone } from './rig.ts'
import { add, clamp01, cross, dot, lookAt, matMul, mul, ortho, perspective, qInv, qMul, qRot, sub, toWorld, unit, type Frame, type Mat4, type Quat, type Vec } from './math.ts'
import type { Motion } from './motion.ts'

interface Head {
  points: number
  triangles: number
  bones: number
  /** Daran erkennt man, ob Netz und Haltungen zusammengehören. */
  build: string
  lo: Vec
  span: number
  /** Säume von Hemd und Shorts, in der Grundstellung */
  hems: { bone: Bone; at: Vec; dir: Vec; radius: number }[]
}
export interface Mesh {
  head: Head
  bind: Frame[]
  index: Uint32Array
  place: Uint16Array
  skin: Uint8Array
}
/** Die genaue Form des Körpers an festen Punkten des Wegs einer Übung */
export interface Poses {
  build: string
  keys: number[]
  reach: number
  /** Je Haltung und Punkt: Korrektur (3), Licht (1), Senkrechte (3), frei (1) */
  shape: Uint8Array
}

/** Lädt eine Datei des Körpers. Sie ist gepackt und gehört zur App, liegt also auch ohne Netz bereit. */
async function open<T>(url: string) {
  const answer = await fetch(url)
  if (!answer.ok || !answer.body) throw new Error('Körper nicht gefunden')
  let raw = await answer.arrayBuffer()
  const magic = new Uint8Array(raw, 0, 2)
  // Manche Server packen beim Ausliefern schon aus.
  if (magic[0] === 0x1f && magic[1] === 0x8b) {
    raw = await new Response(
      new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip')),
    ).arrayBuffer()
  }
  const size = new DataView(raw).getUint32(0, true)
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, size))) as T
  let at = 4 + size
  at += (4 - (at % 4)) % 4
  const take = (bytes: number) => {
    const from = at
    at += bytes
    return from
  }
  return { raw, head, take }
}

export async function loadMesh(url: string): Promise<Mesh> {
  const { raw, head, take } = await open<Head>(url)
  const n = head.points
  const f = new Float32Array(raw, take(head.bones * 28), head.bones * 7)
  // Dreiecke und Orte stehen als Unterschied zum vorigen da, Byte für Byte sortiert.
  const corners = head.triangles * 3
  const steps = new Uint8Array(raw, take(corners * 3), corners * 3)
  const index = new Uint32Array(corners)
  for (let i = 0; i < corners; i++) {
    const code = steps[i] | (steps[corners + i] << 8) | (steps[corners * 2 + i] << 16)
    index[i] = (i >= 3 ? index[i - 3] : 0) + (code & 1 ? -((code + 1) >> 1) : code >> 1)
  }
  const spots = new Uint8Array(raw, take(n * 8), n * 8)
  const place = new Uint16Array(n * 4)
  for (let c = 0; c < 4; c++)
    for (let i = 0; i < n; i++)
      place[i * 4 + c] = (i ? place[i * 4 - 4 + c] : 0) + spots[c * 2 * n + i] + (spots[(c * 2 + 1) * n + i] << 8)
  const skin = new Uint8Array(raw, take(n * 8), n * 8)
  const bind = Array.from({ length: head.bones }, (_, b): Frame => ({
    q: [f[b * 7], f[b * 7 + 1], f[b * 7 + 2], f[b * 7 + 3]],
    p: [f[b * 7 + 4], f[b * 7 + 5], f[b * 7 + 6]],
  }))
  return { head, bind, index, place, skin }
}

export async function loadPoses(url: string): Promise<Poses> {
  const { raw, head, take } = await open<{ build: string; points: number; keys: number[]; reach: number }>(url)
  const n = head.points
  const rows = head.keys.length * n
  const sorted = new Uint8Array(raw, take(rows * 7), rows * 7)
  const shape = new Uint8Array(rows * 8)
  for (let c = 0; c < 7; c++) for (let i = 0; i < rows; i++) shape[i * 8 + c] = sorted[c * rows + i]
  // Jede Haltung steht als Unterschied zur vorigen in der Datei.
  for (let i = n * 8; i < shape.length; i++) shape[i] = (shape[i] + shape[i - n * 8]) & 255
  return { build: head.build, keys: head.keys, reach: head.reach, shape }
}

export interface View {
  body: Body
  /** Punkt des Wegs, siehe `keys` der Übung */
  way: number
  /** 0 = ausgeatmet, 1 = eingeatmet */
  breath: number
  /** Wie stark die beiden gedehnten Stellen leuchten, 0 bis 1 */
  glow: [number, number]
  /** Blickrichtung in Grad: um die Figur herum und von oben */
  around: number
  above: number
  /** Worauf die Kamera schaut und wie weit sie weg ist */
  target: Vec
  distance: number
  /** true = seitenverkehrt, für die zweite Seite der Übung */
  mirrored: boolean
}
export interface Scene {
  /** Stellt die Szene auf eine Übung ein. Danach gilt `draw` für sie. */
  use: (motion: Motion, poses: Poses) => void
  draw: (view: View) => void
  /** Zeichnet ab jetzt gröber, für Geräte, die sonst nicht mitkommen. false = gröber geht es nicht */
  coarser: () => boolean
  dispose: () => void
}

const SHADOW = 2048
const WIDTH = 2048
/** Bildpunkte je CSS-Pixel: feine Striche brauchen viele. Kommt das Gerät nicht mit, werden es weniger. */
const MIN_RATIO = 2
const RATIOS = [3, 2, 1.5]
const NEAR = 0.3
const FAR = 30
/** So viele Stücke kann die leuchtende Stelle haben. */
const GLOWS = 4
/** Ecken und Senkrechte einer Kiste, sechs Seiten zu je zwei Dreiecken: 0 = die eine, 1 = die andere Ecke */
const BOX = [0, 1, 2].flatMap((axis) =>
  [0, 1].flatMap((end) =>
    [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]].map(([a, b]) => {
      const at = [0, 0, 0]
      at[axis] = end
      at[(axis + 1) % 3] = a
      at[(axis + 2) % 3] = b
      return { at, axis }
    }),
  ),
)

/**
 * An welchen Knochen die Striche eines Teils haften, von einem Ende zum anderen.
 * Die Reihenfolge der Teile steht in scripts/body/shape.mjs (PARTS).
 */
const CHAINS: [Bone, Bone, Bone][] = [
  ['head', 'head', 'head'],
  ['head', 'head', 'head'],
  ['armL', 'foreL', 'handL'],
  ['armL', 'foreL', 'handL'],
  ['armR', 'foreR', 'handR'],
  ['armR', 'foreR', 'handR'],
  ['thighL', 'shinL', 'footL'],
  ['thighL', 'shinL', 'footL'],
  ['thighR', 'shinR', 'footR'],
  ['thighR', 'shinR', 'footR'],
  ['armR', 'spine', 'armL'],
  ['armR', 'spine', 'armL'],
  ['thighR', 'pelvis', 'thighL'],
]
/** Die Mitte eines Knochens, von seinem Gelenk aus */
const MIDDLE: Partial<Record<Bone, Vec>> = {
  head: [0, 0.08, 0],
  spine: [0, 0.1, 0],
  ...Object.fromEntries(
    (['L', 'R'] as const).flatMap((s) => [
      ['arm' + s, [0, -0.14, 0]],
      ['fore' + s, [0, -0.12, 0]],
      ['hand' + s, [0, -0.07, 0]],
      ['thigh' + s, [0, -0.21, 0]],
      ['shin' + s, [0, -0.2, 0]],
      ['foot' + s, [0, -0.03, 0.07]],
    ]),
  ),
}

/** Falten in der Kleidung, je ein Strich, der zum Ende hin ausläuft. Es gibt sie auf beiden Seiten. */
const FOLDS: { bone: Bone; from: Vec; to: Vec; width: number; shorts?: boolean }[] = [
  { bone: 'spine', from: [0.162, 1.125, -0.03], to: [0.118, 1.06, 0.09], width: 0.0026 },
  { bone: 'spine', from: [0.166, 1.085, -0.035], to: [0.14, 1.04, 0.06], width: 0.002 },
  { bone: 'chest', from: [0.158, 1.31, 0.015], to: [0.128, 1.262, 0.082], width: 0.0021 },
  { bone: 'spine', from: [0.14, 1.1, -0.075], to: [0.05, 1.055, -0.115], width: 0.0026 },
  { bone: 'thighL', from: [0.02, 0.86, 0.06], to: [0.1, 0.815, 0.095], width: 0.0022, shorts: true },
  { bone: 'thighL', from: [0.024, 0.8, 0.05], to: [0.075, 0.765, 0.09], width: 0.0018, shorts: true },
]

// Gemeinsam für das Bild und den Schatten: bringt einen Netzpunkt in die aktuelle Haltung.
const DEFORM = /* glsl */ `
layout(location = 0) in vec4 aPlace;
layout(location = 1) in uvec4 aBones;
layout(location = 2) in vec4 aWeights;
uniform vec4 uBones[${BONES.length * 3}];
uniform highp sampler2D uKeys;
uniform ivec2 uKey;
uniform float uMix;
uniform int uCount;
uniform vec4 uBox;
uniform float uReach;
uniform float uBreath;
uniform float uFlip;

vec4 cell(int key, int part) {
  int i = (key * uCount + gl_VertexID) * 2 + part;
  return texelFetch(uKeys, ivec2(i % ${WIDTH}, i / ${WIDTH}), 0);
}
void deform(out vec3 bind, out vec3 pos, out vec3 nor, out float open) {
  vec4 a = mix(cell(uKey.x, 0), cell(uKey.y, 0), uMix);
  vec4 b = mix(cell(uKey.x, 1), cell(uKey.y, 1), uMix);
  bind = aPlace.xyz * uBox.w + uBox.xyz;
  open = a.w;
  vec3 n = normalize((b.xyz * 255.0 - 128.0) / 127.0);
  vec3 p = bind + (a.xyz * 255.0 - 128.0) / 127.0 * uReach;
  vec4 r0 = vec4(0.0), r1 = vec4(0.0), r2 = vec4(0.0);
  float lungs = 0.0;
  for (int i = 0; i < 4; i++) {
    int o = int(aBones[i]) * 3;
    float w = aWeights[i];
    r0 += uBones[o] * w;
    r1 += uBones[o + 1] * w;
    r2 += uBones[o + 2] * w;
    if (aBones[i] == 2u) lungs += w;
    if (aBones[i] == 1u) lungs += w * 0.8;
  }
  p += n * lungs * uBreath * 0.0065;
  pos = vec3(dot(r0, vec4(p, 1.0)), dot(r1, vec4(p, 1.0)), dot(r2, vec4(p, 1.0)));
  nor = normalize(vec3(dot(r0.xyz, n), dot(r1.xyz, n), dot(r2.xyz, n)));
  pos.x *= uFlip;
  nor.x *= uFlip;
}
`

/** Rauschen, mit dem alles etwas unregelmäßig wird wie von Hand */
const NOISE = /* glsl */ `
float dice(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float soft(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(dice(i), dice(i + vec2(1, 0)), f.x), mix(dice(i + vec2(0, 1)), dice(i + vec2(1, 1)), f.x), f.y);
}
float dice3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float soft3(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(dice3(i), dice3(i + vec3(1, 0, 0)), f.x), mix(dice3(i + vec3(0, 1, 0)), dice3(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(dice3(i + vec3(0, 0, 1)), dice3(i + vec3(1, 0, 1)), f.x), mix(dice3(i + vec3(0, 1, 1)), dice3(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
`

/**
 * Schraffur: bis zu drei Lagen Striche übereinander, je dunkler, desto mehr und desto breiter.
 * Die erste Lage trägt den Ton, die anderen kreuzen sie schmaler. So bleiben auch dunkle Flächen gestrichelt.
 * `p` in CSS-Pixeln, gemessen von dem Punkt aus, an dem die Striche haften.
 */
const HATCH = /* glsl */ `
float hatch(vec2 p, float tone, vec3 angles) {
  float sum = 0.0;
  for (int k = 0; k < 3; k++) {
    float a = angles[k];
    vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * p;
    q.y += (soft(q * vec2(0.03, 0.05) + float(k) * 9.0) - 0.5) * 3.0;
    float row = floor(q.y / 2.6);
    float along = soft(vec2(q.x * 0.045 + dice(vec2(row, float(k))) * 40.0, row * 3.1));
    float off = abs(fract(q.y / 2.6) - 0.5) * 2.0;
    float need = tone - float(k) * 0.3 + (along - 0.5) * 0.3 * smoothstep(0.02, 0.2, tone);
    float w = clamp(need, 0.0, k == 0 ? 0.74 : k == 1 ? 0.5 : 0.36);
    float press = (0.5 + 0.32 * clamp(tone, 0.0, 1.0)) * (0.8 + 0.4 * along);
    float line = smoothstep(w + 0.14, w - 0.14, off) * smoothstep(0.02, 0.14, need) * press;
    // Wo sich Striche kreuzen, wird es dunkler.
    sum = 1.0 - (1.0 - sum) * (1.0 - line * (k == 0 ? 1.0 : 0.62));
  }
  return sum;
}
`

const BODY_VERTEX = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
${DEFORM}
${NOISE}
layout(location = 3) in float aLevel;
uniform mat4 uView;
uniform mat4 uLightView;
out vec3 vBind;
out vec3 vNor;
out vec4 vLight;
out float vOpen;
out float vLevel;
flat out int vPart;
void main() {
  vec3 pos;
  deform(vBind, pos, vNor, vOpen);
  vPart = int(mod(floor(aPlace.w * 65535.0 + 0.5), 256.0));
  vLevel = aLevel;
  // Der Schatten wird ein Stück vor der Oberfläche gesucht, sonst wirft sie ihn auf sich selbst.
  vLight = uLightView * vec4(pos + vNor * 0.007, 1.0);
  // Die Hand zittert etwas: Der Umriss ist nie ganz glatt. Das haftet am Körper und wandert mit ihm.
  float shake = (soft3(vBind * 12.0) - 0.5) * 0.008 + (soft3(vBind * 31.0 + 5.0) - 0.5) * 0.003;
  gl_Position = uView * vec4(pos + vNor * shake, 1.0);
}`

const SHADOW_VERTEX = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
${DEFORM}
uniform mat4 uView;
void main() {
  vec3 bind, pos, nor;
  float open;
  deform(bind, pos, nor, open);
  gl_Position = uView * vec4(pos, 1.0);
}`

const SHADOW_FRAGMENT = /* glsl */ `#version 300 es
precision mediump float;
void main() {}`

const LIGHT = /* glsl */ `
uniform highp sampler2DShadow uShadow;
uniform vec3 uSun;
uniform float uTexel;
/** Wie viel vom Hauptlicht ankommt: weich, weil viele Stellen daneben mitgefragt werden */
float sunlight(vec4 spot, float spread) {
  vec3 p = spot.xyz / spot.w * 0.5 + 0.5;
  float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
  float sum = 0.0;
  for (int i = 0; i < 10; i++) {
    float r = sqrt((float(i) + 0.5) / 10.0) * spread;
    float a = float(i) * 2.399963 + turn;
    sum += texture(uShadow, vec3(p.xy + vec2(cos(a), sin(a)) * r * uTexel, p.z - 0.0008));
  }
  return sum / 10.0;
}
`

// Erster Durchgang. Er malt noch nichts, sondern notiert für jeden Bildpunkt:
// layer0 = Senkrechte (2), Druck des Stifts, gezeichnete Striche (Falten, Säume)
// layer1 = Teil, Schraffur, Leuchten
const BODY_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
in vec3 vBind;
in vec3 vNor;
in vec4 vLight;
in float vOpen;
in float vLevel;
flat in int vPart;
layout(location = 0) out vec4 layer0;
layout(location = 1) out vec4 layer1;
${NOISE}
${HATCH}
${LIGHT}
uniform vec3 uRight, uUp;
/** Die leuchtende Stelle: Anfang und Radius, Ende und Stärke, worauf sie zu sehen ist */
uniform vec4 uGlowA[${GLOWS}];
uniform vec4 uGlowB[${GLOWS}];
uniform int uGlowOn[${GLOWS}];
uniform float uFlip2, uPx;
uniform vec3 uFace;
uniform vec4 uHemAt[5];
uniform vec3 uHemDir[5];
uniform vec4 uFoldA[${FOLDS.length * 2}];
uniform vec4 uFoldB[${FOLDS.length * 2}];
/** Je Knochen: wo er im Bild steht (2) und wie weit er gedreht ist (Kosinus, Sinus) */
uniform vec4 uHold[${BONES.length}];
/** Je Teil: die drei Knochen, an denen seine Striche haften */
uniform ivec3 uChain[${CHAINS.length}];

float toLine(vec3 p, vec3 a, vec3 b) {
  vec3 ab = b - a;
  return length(p - a - ab * clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0));
}
vec2 held(int bone, vec2 bend) {
  vec4 h = uHold[bone];
  vec2 d = gl_FragCoord.xy / uPx - h.xy + bend;
  return vec2(d.x * h.z + d.y * h.w, d.y * h.z - d.x * h.w) + float(bone) * 37.0;
}

void main() {
  vec3 n = normalize(vNor);
  // Seitenverkehrt gezeichnet, zeigen die Dreiecke andersherum.
  if (gl_FrontFacing == (uFlip2 < 0.0)) n = -n;
  bool hair = vPart == 1, shirt = vPart == 10 || vPart == 11, shorts = vPart == 12;
  // Kopf, Haare, Arme, Beine, Hemd, Shorts: Wo zwei davon aneinandergrenzen, steht später eine Linie.
  float id = vPart < 2 ? float(vPart + 1) : vPart < 10 ? float(vPart / 2 + 2) : shirt ? 7.0 : 8.0;

  float ink = 0.0;
  if (shirt || shorts) {
    vec3 bn = normalize(cross(dFdx(vBind), dFdy(vBind)));
    for (int i = 0; i < ${FOLDS.length * 2}; i++) {
      vec3 a = uFoldA[i].xyz, ab = uFoldB[i].xyz - a, d = vBind - a;
      if ((uFoldB[i].w > 0.5) != shorts) continue;
      vec3 flatAb = ab - bn * dot(ab, bn), flatD = d - bn * dot(d, bn);
      float size = max(dot(flatAb, flatAb), 1e-6);
      float t = clamp(dot(flatD, flatAb) / size, 0.0, 1.0);
      if (abs(dot(d - ab * t, bn)) > 0.045) continue;
      vec3 bow = vec3(0.0, -0.048, 0.0) * t * (1.0 - t);
      bow -= bn * dot(bow, bn);
      bow -= flatAb * dot(bow, flatAb) / size;
      float w = uFoldA[i].w * pow(1.0 - t, 0.7) * smoothstep(0.0, 0.12, t);
      ink = max(ink, 0.9 * smoothstep(w + 0.0006, w - 0.0006, length(flatD - flatAb * t - bow)) * step(0.0004, w));
    }
    for (int i = 0; i < 5; i++) {
      vec3 h = vBind - uHemAt[i].xyz;
      float up = -dot(h, uHemDir[i]);
      if (length(h + uHemDir[i] * up) > uHemAt[i].w * 1.25 || (i > 2) != shorts) continue;
      ink = max(ink, 0.4 * smoothstep(0.0016, 0.0008, abs(up - 0.016)));
    }
  }

  // Die gedehnte Stelle. Wo zwei Stücke aneinanderstoßen, gehen sie weich ineinander über.
  float glow = 0.0;
  int skinOf = shirt ? 1 : shorts ? 2 : vPart > 5 ? 4 : vPart > 1 ? 8 : 0;
  for (int i = 0; i < ${GLOWS}; i++) {
    if ((uGlowOn[i] & skinOf) == 0) continue;
    float g = clamp(1.0 - toLine(vBind, uGlowA[i].xyz, uGlowB[i].xyz) / uGlowA[i].w, 0.0, 1.0) * uGlowB[i].w;
    float join = max(0.4 - abs(g - glow), 0.0) / 0.4;
    glow = max(g, glow) + (g > 0.0 && glow > 0.0 ? join * join * 0.1 * min(1.0, min(g, glow) * 5.0) : 0.0);
  }

  // Wie dunkel die Stelle ist: die eigene Farbe, dazu der Schatten
  float lit = sunlight(vLight, 2.5);
  float light = smoothstep(-0.35, 0.75, dot(n, uSun)) * mix(0.45, 1.0, lit);
  float own = hair ? 0.62 : shirt ? 0.12 : shorts ? 0.5 : 0.0;
  float tone = own + (1.0 - light) * (hair || shorts ? 1.0 : shirt ? 0.46 : 0.42) + smoothstep(0.55, 0.15, vOpen) * 0.25;
  if (vPart == 0) {
    // Das Gesicht bleibt frei, damit die Figur niemand Bestimmtes ist. Von der Stirn läuft Schraffur aus:
    // So wirkt es wie eine Skizze und nicht wie eine Maske.
    vec3 f = vBind - uFace;
    tone += smoothstep(-0.055, 0.06, f.y) * smoothstep(0.0, 0.05, f.z) * 0.29;
  }
  vec3 angles = vec3(0.92, 0.55, -0.5) + (shirt ? 0.25 : 0.0);
  // Jeder Knochen nimmt seine Striche mit. Am Gelenk laufen beide Lagen kurz übereinander.
  float level = clamp(vLevel, 0.0, 2.0);
  int low = min(int(level), 1);
  float f = level - float(low);
  float lead = 0.0;
  // Die Striche biegen sich etwas um die Form, an den Haaren am stärksten. An den Händen ist dafür kein Platz.
  vec2 bend = vec2(dot(n, uRight), dot(n, uUp)) * (hair ? 11.0 : vPart == 3 || vPart == 5 ? 0.0 : 4.0);
  if (f < 0.65) lead = hatch(held(uChain[vPart][low], bend), tone, angles) * smoothstep(0.65, 0.5, f);
  if (f > 0.35) lead = max(lead, hatch(held(uChain[vPart][low + 1], bend), tone, angles) * smoothstep(0.35, 0.5, f));

  layer0 = vec4(vec2(dot(n, uRight), dot(n, uUp)) * 0.5 + 0.5, soft3(vBind * 15.0 + 3.0), ink);
  layer1 = vec4(id / 16.0, lead, min(glow, 1.0), tone * 0.5);
}`

const FLOOR_VERTEX = /* glsl */ `#version 300 es
precision highp float;
uniform mat4 uView;
uniform mat4 uLightView;
out vec3 vPos;
out vec4 vLight;
void main() {
  vPos = vec3(float(gl_VertexID & 1) * 14.0 - 7.0, 0.0, float(gl_VertexID >> 1) * 14.0 - 7.0);
  vLight = uLightView * vec4(vPos + vec3(0.0, 0.004, 0.0), 1.0);
  gl_Position = uView * vec4(vPos, 1.0);
}`

const FLOOR_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in vec3 vPos;
in vec4 vLight;
layout(location = 0) out vec4 layer0;
layout(location = 1) out vec4 layer1;
${NOISE}
${HATCH}
${LIGHT}
uniform float uPx;
uniform vec2 uMiddle;
/** Matte: Mitte (z), halbe Breite und Länge. Breite 0 = keine Matte */
uniform vec3 uMat;
void main() {
  // Die Matte: ein Rechteck mit runden Ecken, der Rand etwas unruhig
  vec2 q = abs(vPos.xz - vec2(0.0, uMat.x)) - uMat.yz + 0.035;
  float edge = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.035;
  edge += (soft(vPos.xz * 4.0 + 20.0) - 0.5) * 0.016;
  bool mat = uMat.y > 0.0 && edge < 0.0;
  float dark = 1.0 - mix(1.0, sunlight(vLight, 3.5), smoothstep(1.9, 1.5, length(vPos.xz)));
  float tone = mat ? 0.1 + dark * 0.5 : dark * 0.3;
  float lead = tone > 0.01 ? hatch(gl_FragCoord.xy / uPx - uMiddle, tone, vec3(0.12, 0.3, 0.6)) : 0.0;
  layer0 = vec4(0.5, 0.5, soft(vPos.xz * 15.0), 0.0);
  layer1 = vec4(mat ? 9.0 / 16.0 : 0.0, lead, 0.0, tone * 0.5);
}`

// Der Türrahmen: nur Umriss und ein wenig Schraffur, damit die Figur die Hauptsache bleibt
const BOX_VERTEX = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aSpot;
layout(location = 1) in float aAxis;
uniform mat4 uView;
uniform float uFlip;
out vec3 vPos;
flat out int vAxis;
${NOISE}
void main() {
  vPos = aSpot * vec3(uFlip, 1.0, 1.0);
  vAxis = int(aAxis + 0.5);
  gl_Position = uView * vec4(vPos + (soft3(aSpot * 9.0) - 0.5) * 0.006, 1.0);
}`

const BOX_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in vec3 vPos;
flat in int vAxis;
layout(location = 0) out vec4 layer0;
layout(location = 1) out vec4 layer1;
${NOISE}
${HATCH}
uniform float uPx;
uniform vec2 uMiddle;
void main() {
  float tone = vAxis == 0 ? 0.34 : vAxis == 1 ? 0.05 : 0.1;
  float lead = hatch(gl_FragCoord.xy / uPx - uMiddle, tone, vec3(1.35, 0.9, 0.4));
  layer0 = vec4(0.5, 0.5, soft3(vPos * 6.0), 0.0);
  layer1 = vec4(float(10 + vAxis) / 16.0, lead, 0.0, tone * 0.5);
}`

const SCREEN_VERTEX = /* glsl */ `#version 300 es
void main() {
  gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0);
}`

// Zweiter Durchgang: Wo verläuft eine Linie? Sie gehört immer zu dem, was weiter vorn liegt.
// r = Umriss, g = innere Linie, b = Druck des Stifts, a = Knick in der Oberfläche
const EDGE_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uLayer0, uLayer1;
uniform highp sampler2D uDepth;
uniform ivec2 uMost;
uniform float uPx;
out vec4 edge;
ivec2 inside(ivec2 c) { return clamp(c, ivec2(0), uMost); }
int idAt(ivec2 c) { return int(texelFetch(uLayer1, inside(c), 0).r * 16.0 + 0.5); }
/** Abstand zur Kamera in Metern, passend zu NEAR und FAR */
float farAt(ivec2 c) {
  float d = texelFetch(uDepth, inside(c), 0).r * 2.0 - 1.0;
  return 2.0 * ${NEAR.toFixed(2)} * ${FAR.toFixed(2)} / (${(FAR + NEAR).toFixed(2)} - d * ${(FAR - NEAR).toFixed(2)});
}
bool isBody(int id) { return id > 0 && id < 9; }
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  int id = idAt(c);
  edge = vec4(0.0, 0.0, texelFetch(uLayer0, c, 0).b, 0.0);
  ivec2 way[4] = ivec2[4](ivec2(1, 0), ivec2(0, 1), ivec2(1, 1), ivec2(1, -1));
  if (!isBody(id)) {
    // Rand der Matte und Kanten des Türrahmens
    for (int i = 0; i < 2; i++) {
      int j = idAt(c + way[i]);
      if (j != id && !isBody(j)) edge.g = max(id, j) > 9 ? 0.85 : 0.6;
    }
    return;
  }
  float z = farAt(c);
  int reach = int(uPx + 0.5);
  for (int i = 0; i < 4; i++) {
    int a = idAt(c + way[i]), b = idAt(c - way[i]);
    float za = farAt(c + way[i]), zb = farAt(c - way[i]);
    if (i < 2) {
      // Verdeckt der Türrahmen den Körper, gehört die Linie zum Rahmen und ist kein Umriss.
      if ((!isBody(a) && !(a > 9 && za < z)) || (!isBody(b) && !(b > 9 && zb < z))) edge.r = 1.0;
      else if (a > 9 || b > 9) edge.g = 0.85;
      if ((isBody(a) && a != id && z < za) || (isBody(b) && b != id && z < zb)) edge.g = 1.0;
      if (a == id && b == id) edge.g = max(edge.g, smoothstep(0.006, 0.013, za + zb - 2.0 * z));
    }
    ivec2 step_ = i < 2 ? way[i] * reach : ivec2(round(vec2(way[i]) * uPx * 0.7071));
    if (idAt(c + step_) == id && idAt(c - step_) == id) {
      vec2 turn = texelFetch(uLayer0, inside(c - step_), 0).xy - texelFetch(uLayer0, inside(c + step_), 0).xy;
      edge.a = max(edge.a, dot(turn, normalize(vec2(way[i]))) * 2.0);
    }
  }
}`

// Dritter Durchgang: das fertige Blatt. Das Papier hat ein feines Korn, das den Strich aufraut.
const PAPER_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uLayer0, uLayer1, uEdge;
uniform vec3 uGround, uPencil, uGlowColor;
uniform vec2 uMiddle;
uniform ivec2 uMost;
uniform float uPx;
out vec4 color;
${NOISE}
/** Ist in der Nähe überhaupt eine Linie? Eine verkleinerte Fassung der Linien beantwortet das schnell. */
bool near(vec2 at) {
  vec2 size = vec2(textureSize(uEdge, 0));
  vec4 e = textureLod(uEdge, (at + 2.0) / size, 3.0) + textureLod(uEdge, (at - 2.0) / size, 3.0);
  return e.r + e.g > 0.0;
}
float cover(float d, float w) { return smoothstep(w + 0.24, w - 0.24, d); }
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec2 p = gl_FragCoord.xy / uPx;
  vec4 layer1 = texelFetch(uLayer1, c, 0);
  float line = max(texelFetch(uLayer0, c, 0).a, smoothstep(0.42, 0.7, texelFetch(uEdge, c, 0).a) * 0.75);

  if (near(gl_FragCoord.xy)) {
    int r = int(ceil(1.5 * uPx));
    for (int y = -r; y <= r; y++) for (int x = -r; x <= r; x++) {
      float d = length(vec2(x, y)) / uPx;
      if (d > 1.6) continue;
      vec4 e = texelFetch(uEdge, clamp(c + ivec2(x, y), ivec2(0), uMost), 0);
      if (e.r + e.g == 0.0) continue;
      float w = mix(0.4, 1.15, e.b);
      line = max(line, max(e.r * cover(d, w * 1.15), e.g * cover(d, w * 0.62)));
    }
  }
  // Ein zweiter, leicht versetzter Strich am Umriss, wie beim Skizzieren
  vec2 q = p - uMiddle;
  vec2 beside = gl_FragCoord.xy + (vec2(soft(q * 0.018 + 90.0), soft(q * 0.018 + 120.0)) - 0.5) * 9.0 * uPx;
  if (near(beside)) {
    int r = int(ceil(0.66 * uPx));
    for (int y = -r; y <= r; y++) for (int x = -r; x <= r; x++) {
      float e = texelFetch(uEdge, clamp(ivec2(beside) + ivec2(x, y), ivec2(0), uMost), 0).r;
      if (e > 0.0) line = max(line, cover(length(vec2(x, y)) / uPx, 0.42) * 0.55);
    }
  }

  float grain = soft(p * 1.3) * 0.5 + soft(p * 2.73 + 3.7) * 0.27 + soft(p * 5.6 + 9.1) * 0.23;
  float lead = layer1.g * smoothstep(0.2, 0.55, grain + layer1.a * 0.5);
  line *= mix(0.6, 1.0, smoothstep(0.3, 0.5, grain));
  float hot = smoothstep(0.1, 0.75, layer1.b);
  vec3 result = mix(uGround, uGlowColor, hot * 0.92);
  result = mix(result, mix(uPencil, uGlowColor * uGlowColor * 0.62, hot), lead * mix(0.78, 0.6, hot));
  result = mix(result, uPencil * 0.85, line * 0.92);
  color = vec4(result, 1.0);
}`

function build(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
  const program = gl.createProgram()
  for (const [kind, text] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(kind)
    if (!shader) throw new Error('Kein WebGL')
    gl.shaderSource(shader, text)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost())
      throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader')
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost())
    throw new Error(gl.getProgramInfoLog(program) ?? 'Programm')
  const known = new Map<string, WebGLUniformLocation | null>()
  const at = (name: string) => {
    if (!known.has(name)) known.set(name, gl.getUniformLocation(program, name))
    return known.get(name) ?? null
  }
  return { program, at }
}

const rgb = (text: string): Vec => {
  const m = /^#([0-9a-f]{6})$/i.exec(text.trim())
  const n = m ? parseInt(m[1], 16) : 0x888888
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

const COLORS = {
  uGround: '--wn-cream',
  uPencil: '--wn-pencil',
  uGlowColor: '--wn-glow',
}

/** Bereitet alles zum Zeichnen vor. Liefert null, wenn das Gerät kein WebGL 2 kann. */
export function createScene(canvas: HTMLCanvasElement, model: Mesh): Scene | null {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' })
  if (!gl) return null
  const { head } = model
  const body = build(gl, BODY_VERTEX, BODY_FRAGMENT)
  const cast = build(gl, SHADOW_VERTEX, SHADOW_FRAGMENT)
  const floor = build(gl, FLOOR_VERTEX, FLOOR_FRAGMENT)
  const props = build(gl, BOX_VERTEX, BOX_FRAGMENT)
  const edges = build(gl, SCREEN_VERTEX, EDGE_FRAGMENT)
  const paper = build(gl, SCREEN_VERTEX, PAPER_FRAGMENT)

  const buffers: WebGLBuffer[] = []
  const textures: WebGLTexture[] = []
  const buffer = (target: number, data: ArrayBufferView) => {
    const b = gl.createBuffer()
    buffers.push(b)
    gl.bindBuffer(target, b)
    gl.bufferData(target, data, gl.STATIC_DRAW)
  }
  const bodyArray = gl.createVertexArray()
  gl.bindVertexArray(bodyArray)
  buffer(gl.ARRAY_BUFFER, model.place)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 4, gl.UNSIGNED_SHORT, true, 8, 0)
  buffer(gl.ARRAY_BUFFER, model.skin)
  gl.enableVertexAttribArray(1)
  gl.vertexAttribIPointer(1, 4, gl.UNSIGNED_BYTE, 8, 0)
  gl.enableVertexAttribArray(2)
  gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 8, 4)
  // Wo ein Punkt in der Kette seines Teils liegt: 0, 1 oder 2, am Gelenk dazwischen
  const nameOf = (bone: number) => BONES[bone].replace(/^(knuckle|finger)/, 'hand') as Bone
  const levels = new Float32Array(head.points)
  for (let i = 0; i < head.points; i++) {
    const chain = CHAINS[model.place[i * 4 + 3] & 255]
    // Knochen außerhalb der Kette zählen am Rumpf zur Mitte, an Armen und Beinen zum Anfang.
    const other = chain[1] === 'spine' || chain[1] === 'pelvis' ? 1 : 0
    let all = 0
    for (let k = 0; k < 4; k++) {
      const found = chain.indexOf(nameOf(model.skin[i * 8 + k]))
      const weight = model.skin[i * 8 + 4 + k]
      levels[i] += (found < 0 ? other : found) * weight
      all += weight
    }
    levels[i] /= all || 1
  }
  buffer(gl.ARRAY_BUFFER, levels)
  gl.enableVertexAttribArray(3)
  gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 0, 0)
  buffer(gl.ELEMENT_ARRAY_BUFFER, model.index)
  const boxArray = gl.createVertexArray()
  gl.bindVertexArray(boxArray)
  const boxes = gl.createBuffer()
  buffers.push(boxes)
  gl.bindBuffer(gl.ARRAY_BUFFER, boxes)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0)
  gl.enableVertexAttribArray(1)
  gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 16, 12)
  gl.bindVertexArray(null)

  const texture = (unit: number, filter: number) => {
    const t = gl.createTexture()
    textures.push(t)
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, t)
    for (const name of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, name, filter)
    for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE)
    return t
  }
  const shapes = texture(0, gl.NEAREST)

  const depth = texture(2, gl.LINEAR)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW, SHADOW, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE)
  const shadow = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadow)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0)
  gl.drawBuffers([gl.NONE])

  // Die Zwischenbilder: zwei Schichten, Tiefe und Linien. So groß wie das Feld auf dem Bildschirm,
  // aufgerundet auf Vielfache von 8. Sonst gehen beim Verkleinern der Linien einzelne Spalten verloren.
  const layers = [3, 4, 5, 6].map((unit) => texture(unit, gl.NEAREST))
  gl.activeTexture(gl.TEXTURE6)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST)
  const first = gl.createFramebuffer()
  const second = gl.createFramebuffer()
  let size = ''
  const resize = (width: number, height: number) => {
    const w = Math.ceil(width / 8) * 8
    const h = Math.ceil(height / 8) * 8
    if (size === `${w}x${h}`) return
    size = `${w}x${h}`
    layers.forEach((layer, i) => {
      gl.activeTexture(gl.TEXTURE3 + i)
      gl.bindTexture(gl.TEXTURE_2D, layer)
      if (i === 2) gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null)
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    })
    gl.bindFramebuffer(gl.FRAMEBUFFER, first)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, layers[0], 0)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, layers[1], 0)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, layers[2], 0)
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1])
    gl.bindFramebuffer(gl.FRAMEBUFFER, second)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, layers[3], 0)
  }

  const style = getComputedStyle(canvas)
  const colors = Object.entries(COLORS).map(([name, v]) => [name, rgb(style.getPropertyValue(v))] as const)

  // Feste Punkte am Körper, in der Haltung, in der das Netz gebaut ist
  const bindAt = (bone: (typeof BONES)[number], rest: Vec): Vec =>
    toWorld(model.bind[BONES.indexOf(bone)], sub(rest, JOINT[bone]))
  const face = bindAt('head', [0, 1.6425, -0.01])
  const hemAt = head.hems.flatMap((h) => [...bindAt(h.bone, h.at), h.radius])
  const hemDir = head.hems.flatMap((h) => qRot(model.bind[BONES.indexOf(h.bone)].q, h.dir))
  const folds = FOLDS.flatMap((f) => [
    f,
    { ...f, bone: f.bone.replace(/L$/, 'R') as Bone, from: [-f.from[0], f.from[1], f.from[2]] as Vec, to: [-f.to[0], f.to[1], f.to[2]] as Vec },
  ])
  const foldA = folds.flatMap((f) => [...bindAt(f.bone, f.from), f.width])
  const foldB = folds.flatMap((f) => [...bindAt(f.bone, f.to), f.shorts ? 1 : 0])
  const chains = CHAINS.flatMap((c) => c.map((b) => BONES.indexOf(b)))
  const held = new Float32Array(BONES.length * 4)
  const back: Quat[] = model.bind.map((b) => qInv(b.q))
  const bones = new Float32Array(BONES.length * 12)

  const setBones = (pose: Body) => {
    BONES.forEach((name, i) => {
      const f = pose[name]
      const q = qMul(f.q, back[i])
      const p = sub(f.p, qRot(q, model.bind[i].p))
      const [x, y, z, w] = q
      bones.set(
        [
          1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), p[0],
          2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), p[1],
          2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), p[2],
        ],
        i * 12,
      )
    })
  }

  // Was zur eingestellten Übung gehört
  let now: { motion: Motion; keys: number[]; reach: number; main: Body; glowA: number[]; glowB: Vec[]; corners: number } | null = null

  const useBody = (p: typeof body, view: View, key: number, mix: number, matrix: Mat4) => {
    if (!now) return
    gl.useProgram(p.program)
    gl.uniform4fv(p.at('uBones'), bones)
    gl.uniform1i(p.at('uKeys'), 0)
    gl.uniform2i(p.at('uKey'), key, Math.min(key + 1, now.keys.length - 1))
    gl.uniform1f(p.at('uMix'), mix)
    gl.uniform1i(p.at('uCount'), head.points)
    gl.uniform4f(p.at('uBox'), head.lo[0], head.lo[1], head.lo[2], head.span)
    gl.uniform1f(p.at('uReach'), now.reach)
    gl.uniform1f(p.at('uBreath'), view.breath)
    gl.uniform1f(p.at('uFlip'), view.mirrored ? -1 : 1)
    gl.uniformMatrix4fv(p.at('uView'), false, matrix)
    gl.bindVertexArray(bodyArray)
  }

  let grade = 0
  return {
    use(motion, poses) {
      if (poses.build !== head.build) throw new Error('Haltungen passen nicht zum Körper')
      const rows = Math.ceil(poses.shape.length / 4 / WIDTH)
      const filled = new Uint8Array(WIDTH * rows * 4)
      filled.set(poses.shape)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, shapes)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, WIDTH, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, filled)
      const corners = (motion.boxes ?? []).flatMap((box) =>
        BOX.flatMap(({ at, axis }) => [...at.map((end, i) => box[end][i]), axis]),
      )
      gl.bindBuffer(gl.ARRAY_BUFFER, boxes)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(corners), gl.STATIC_DRAW)
      now = {
        motion,
        keys: poses.keys,
        reach: poses.reach,
        // Auf diese Haltung kommt es an: Dort liegen die Striche genau so, wie sie entworfen sind.
        main: motion.body(motion.end, 0),
        glowA: motion.glows.flatMap((g) => [...bindAt(...g.from), g.radius]),
        glowB: motion.glows.map((g) => bindAt(...g.to)),
        corners: corners.length / 4,
      }
    },
    coarser() {
      if (grade === RATIOS.length - 1) return false
      grade++
      return true
    },
    draw(view) {
      const ratio = Math.min(RATIOS[grade], Math.max(MIN_RATIO, window.devicePixelRatio || 1))
      const w = Math.round(canvas.clientWidth * ratio)
      const h = Math.round(canvas.clientHeight * ratio)
      if (!now || w === 0 || h === 0 || gl.isContextLost()) return
      const { motion, keys, main } = now
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      setBones(view.body)
      let key = keys.length - 2
      while (key > 0 && keys[key] > view.way) key--
      const mix = clamp01((view.way - keys[key]) / (keys[key + 1] - keys[key]))

      const a = (view.around * Math.PI) / 180
      const b = (view.above * Math.PI) / 180
      const target: Vec = [view.target[0] * (view.mirrored ? -1 : 1), view.target[1], view.target[2]]
      const eye = add(target, mul([Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)], view.distance))
      const camera = matMul(perspective(26, w / h, NEAR, FAR), lookAt(eye, target))
      // Das Hauptlicht steht vorn über der Figur und wandert nur wenig mit dem Blick mit.
      // Auf der zweiten Seite kommt es wie die Figur seitenverkehrt.
      const flip = view.mirrored ? -1 : 1
      const turn = 0.6 * Math.sin(a * flip) - 0.55
      const sun = unit([Math.sin(turn) * 0.75 * flip, 1.0, Math.cos(turn) * 0.75])
      const { middle, half } = motion.shade
      const lamp = matMul(ortho(half, 0.5, 6), lookAt(add(middle, mul(sun, 3)), middle))

      // Wo jeder Knochen im Bild steht und wie weit er sich gegenüber der wichtigsten Haltung gedreht hat
      const ahead = unit(sub(eye, target))
      const right = unit([ahead[2], 0, -ahead[0]])
      const above = cross(ahead, right)
      const onPaper = (p: Vec): [number, number] => {
        const deep = camera[3] * p[0] + camera[7] * p[1] + camera[11] * p[2] + camera[15]
        const x = camera[0] * p[0] + camera[4] * p[1] + camera[8] * p[2] + camera[12]
        const y = camera[1] * p[0] + camera[5] * p[1] + camera[9] * p[2] + camera[13]
        return [((x / deep + 1) * w) / 2 / ratio, ((y / deep + 1) * h) / 2 / ratio]
      }
      const axis: Vec = [ahead[0] * flip, ahead[1], ahead[2]]
      BONES.forEach((name, i) => {
        const at = toWorld(view.body[name], MIDDLE[name] ?? [0, 0, 0])
        const q = qMul(view.body[name].q, qInv(main[name].q))
        const s = q[3] < 0 ? -1 : 1
        const angle = 2 * Math.atan2(dot([q[0], q[1], q[2]], axis) * s, q[3] * s) * flip
        held.set([...onPaper([at[0] * flip, at[1], at[2]]), Math.cos(angle), Math.sin(angle)], i * 4)
      })
      const mid = onPaper([0, 0, motion.mat?.z ?? 0])

      gl.enable(gl.DEPTH_TEST)
      gl.disable(gl.CULL_FACE)
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadow)
      gl.viewport(0, 0, SHADOW, SHADOW)
      gl.clear(gl.DEPTH_BUFFER_BIT)
      useBody(cast, view, key, mix, lamp)
      gl.drawElements(gl.TRIANGLES, model.index.length, gl.UNSIGNED_INT, 0)

      resize(w, h)
      gl.bindFramebuffer(gl.FRAMEBUFFER, first)
      gl.viewport(0, 0, w, h)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)

      const shared = (p: typeof body) => {
        gl.uniform1i(p.at('uShadow'), 2)
        gl.uniform1f(p.at('uTexel'), 1 / SHADOW)
        gl.uniform3fv(p.at('uSun'), sun)
        gl.uniformMatrix4fv(p.at('uLightView'), false, lamp)
        gl.uniform1f(p.at('uPx'), ratio)
      }
      useBody(body, view, key, mix, camera)
      shared(body)
      gl.uniform3fv(body.at('uRight'), right)
      gl.uniform3fv(body.at('uUp'), above)
      const glows = motion.glows
      const spare = Array.from({ length: GLOWS - glows.length }, () => 0)
      gl.uniform4fv(body.at('uGlowA'), [...now.glowA, ...spare.flatMap(() => [0, 0, 0, 1])])
      gl.uniform4fv(body.at('uGlowB'), [
        ...glows.flatMap((g, i) => [...now!.glowB[i], view.glow[g.group ?? 0]]),
        ...spare.flatMap(() => [0, 0, 0, 0]),
      ])
      gl.uniform1iv(body.at('uGlowOn'), [...glows.map((g) => g.on), ...spare])
      gl.uniform1f(body.at('uFlip2'), flip)
      gl.uniform3fv(body.at('uFace'), face)
      gl.uniform4fv(body.at('uHemAt'), hemAt)
      gl.uniform3fv(body.at('uHemDir'), hemDir)
      gl.uniform4fv(body.at('uFoldA'), foldA)
      gl.uniform4fv(body.at('uFoldB'), foldB)
      gl.uniform3iv(body.at('uChain'), chains)
      gl.uniform4fv(body.at('uHold'), held)
      gl.drawElements(gl.TRIANGLES, model.index.length, gl.UNSIGNED_INT, 0)

      gl.useProgram(floor.program)
      shared(floor)
      gl.uniformMatrix4fv(floor.at('uView'), false, camera)
      gl.uniform2fv(floor.at('uMiddle'), mid)
      gl.uniform3f(floor.at('uMat'), motion.mat?.z ?? 0, motion.mat?.wide ?? 0, motion.mat?.long ?? 0)
      gl.bindVertexArray(null)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

      if (now.corners > 0) {
        gl.useProgram(props.program)
        gl.uniformMatrix4fv(props.at('uView'), false, camera)
        gl.uniform1f(props.at('uFlip'), flip)
        gl.uniform1f(props.at('uPx'), ratio)
        gl.uniform2fv(props.at('uMiddle'), mid)
        gl.bindVertexArray(boxArray)
        gl.drawArrays(gl.TRIANGLES, 0, now.corners)
        gl.bindVertexArray(null)
      }

      gl.disable(gl.DEPTH_TEST)
      gl.bindFramebuffer(gl.FRAMEBUFFER, second)
      gl.useProgram(edges.program)
      gl.uniform1i(edges.at('uLayer0'), 3)
      gl.uniform1i(edges.at('uLayer1'), 4)
      gl.uniform1i(edges.at('uDepth'), 5)
      gl.uniform1f(edges.at('uPx'), ratio)
      gl.uniform2i(edges.at('uMost'), w - 1, h - 1)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.activeTexture(gl.TEXTURE6)
      gl.generateMipmap(gl.TEXTURE_2D)

      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.useProgram(paper.program)
      gl.uniform1i(paper.at('uLayer0'), 3)
      gl.uniform1i(paper.at('uLayer1'), 4)
      gl.uniform1i(paper.at('uEdge'), 6)
      gl.uniform1f(paper.at('uPx'), ratio)
      gl.uniform2i(paper.at('uMost'), w - 1, h - 1)
      gl.uniform2fv(paper.at('uMiddle'), mid)
      for (const [name, value] of colors) gl.uniform3fv(paper.at(name), value)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    dispose() {
      for (const p of [body, cast, floor, props, edges, paper]) gl.deleteProgram(p.program)
      for (const b of buffers) gl.deleteBuffer(b)
      for (const t of textures) gl.deleteTexture(t)
      for (const f of [shadow, first, second]) gl.deleteFramebuffer(f)
      // Den Speicher der Grafikeinheit erst freigeben, wenn das Feld wirklich weg ist.
      window.setTimeout(() => {
        if (!canvas.isConnected) gl.getExtension('WEBGL_lose_context')?.loseContext()
      })
    },
  }
}

// Diese Helfer nutzt auch die stehende Figur in der Statistik (src/body/figure-scene.ts, stand.ts).
export { build, NOISE, open as openPacked, rgb, SCREEN_VERTEX }
