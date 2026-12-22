// Zeichnet den 3D-Körper mit WebGL 2: Haut, Stoff, Haare, Matte, Licht und Schatten.
// Ohne Zusatzbibliothek. Das Netz kommt aus src/body/koerper.bin (gebaut von scripts/make-body.mjs),
// die Haltung aus src/body/lunge.ts. Die Farben liest die Szene aus src/walnut.css.

import { JOINT, BONES, type Body, type Bone } from './rig.ts'
import { add, clamp01, lookAt, matMul, mul, ortho, perspective, qInv, qMul, qRot, sub, toWorld, unit, type Frame, type Mat4, type Quat, type Vec } from './math.ts'

interface Head {
  points: number
  triangles: number
  bones: number
  keys: number[]
  lo: Vec
  span: number
  reach: number
  ground: { x0: number; z0: number; size: number; cells: number }
  /** Säume von Hemd und Shorts, in der Grundstellung */
  hems: { bone: Bone; at: Vec; dir: Vec; radius: number }[]
}
export interface Model {
  head: Head
  bind: Frame[]
  index: Uint32Array
  place: Uint16Array
  skin: Uint8Array
  /** Je Haltung und Punkt: Korrektur (3), Licht (1), Senkrechte (3), frei (1) */
  keys: Uint8Array
  ground: Uint8Array
}

/** Lädt den Körper. Die Datei ist gepackt und gehört zur App, liegt also auch ohne Netz bereit. */
export async function loadModel(url: string): Promise<Model> {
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
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, size))) as Head
  let at = 4 + size
  at += (4 - (at % 4)) % 4
  const take = (bytes: number) => {
    const from = at
    at += bytes
    return from
  }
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
  const rows = head.keys.length * n
  const sorted = new Uint8Array(raw, take(rows * 7), rows * 7)
  const ground = new Uint8Array(raw, take(head.keys.length * head.ground.cells ** 2))
  const keys = new Uint8Array(rows * 8)
  for (let c = 0; c < 7; c++) for (let i = 0; i < rows; i++) keys[i * 8 + c] = sorted[c * rows + i]
  // Jede Haltung steht als Unterschied zur vorigen in der Datei.
  for (let i = n * 8; i < keys.length; i++) keys[i] = (keys[i] + keys[i - n * 8]) & 255
  const bind = Array.from({ length: head.bones }, (_, b): Frame => ({
    q: [f[b * 7], f[b * 7 + 1], f[b * 7 + 2], f[b * 7 + 3]],
    p: [f[b * 7 + 4], f[b * 7 + 5], f[b * 7 + 6]],
  }))
  return { head, bind, index, place, skin, keys, ground }
}

export interface View {
  body: Body
  /** Punkt des Wegs, siehe LUNGE_KEYS */
  way: number
  /** 0 = ausgeatmet, 1 = eingeatmet */
  breath: number
  /** Wie stark die gedehnte Stelle leuchtet, 0 bis 1 */
  glow: number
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
  draw: (view: View) => void
  dispose: () => void
}

const SHADOW = 2048
const WIDTH = 2048
const MAX_RATIO = 2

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

const BODY_VERTEX = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
${DEFORM}
uniform mat4 uView;
uniform mat4 uLightView;
out vec3 vBind;
out vec3 vPos;
out vec3 vNor;
out vec4 vLight;
out float vOpen;
flat out float vMaterial;
void main() {
  deform(vBind, vPos, vNor, vOpen);
  vMaterial = floor(aPlace.w * 65535.0 / 256.0 + 0.001);
  // Der Schatten wird ein Stück vor der Oberfläche gesucht, sonst wirft sie ihn auf sich selbst.
  vLight = uLightView * vec4(vPos + vNor * 0.007, 1.0);
  gl_Position = uView * vec4(vPos, 1.0);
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
float noise(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}
/** Wie viel vom Hauptlicht ankommt: weich, weil viele Stellen daneben mitgefragt werden */
float sunlight(vec4 spot, float spread) {
  vec3 p = spot.xyz / spot.w * 0.5 + 0.5;
  float turn = noise(gl_FragCoord.xy) * 6.2831853;
  float sum = 0.0;
  for (int i = 0; i < 14; i++) {
    float r = sqrt((float(i) + 0.5) / 14.0) * spread;
    float a = float(i) * 2.399963 + turn;
    sum += texture(uShadow, vec3(p.xy + vec2(cos(a), sin(a)) * r * uTexel, p.z - 0.0008));
  }
  return sum / 14.0;
}
vec3 toLinear(vec3 c) { return pow(c, vec3(2.2)); }
vec3 toScreen(vec3 c) { return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)); }
`

const BODY_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in vec3 vBind;
in vec3 vPos;
in vec3 vNor;
in vec4 vLight;
in float vOpen;
flat in float vMaterial;
out vec4 color;
${LIGHT}
uniform vec3 uEye;
uniform vec3 uSkin, uShirt, uShorts, uHair, uGlowColor, uGround, uMat;
uniform vec3 uGlowA, uGlowB, uGlowC;
uniform float uGlow;
uniform float uFlipLight;
uniform vec3 uFace;
uniform vec3 uHands[2];
uniform vec4 uHemAt[5];
uniform vec3 uHemDir[5];

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float cloud(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float toLine(vec3 p, vec3 a, vec3 b, out float t) {
  vec3 ab = b - a;
  t = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0);
  return length(p - a - ab * t);
}
float shine(vec3 n, vec3 v, vec3 l, float rough) {
  vec3 h = normalize(v + l);
  float a = rough * rough;
  float d = max(dot(n, h), 0.0);
  float q = d * d * (a * a - 1.0) + 1.0;
  float D = a * a / (3.14159 * q * q);
  float vh = max(dot(v, h), 0.0);
  return D * 0.25 / max(vh * vh * (rough + 0.5), 0.05);
}

void main() {
  vec3 n = normalize(vNor);
  vec3 v = normalize(uEye - vPos);
  // Seitenverkehrt gezeichnet, zeigen die Dreiecke andersherum.
  if (gl_FrontFacing == (uFlipLight < 0.0)) n = -n;
  float open = vOpen;
  vec3 face = vBind - uFace;
  face.x = abs(face.x);

  bool skin = vMaterial < 0.5;
  bool hair = vMaterial > 2.5;
  vec3 base;
  float rough;
  if (skin) {
    base = toLinear(uSkin);
    base = mix(vec3(dot(base, vec3(0.3, 0.59, 0.11))), base, 0.86);
    // Etwas mehr Farbe an Wangen, Nase, Ohren und Händen
    float warm = exp(-dot(face - vec3(0.037, -0.027, 0.066), face - vec3(0.037, -0.027, 0.066)) * 1500.0) * 0.42;
    warm += exp(-dot(face - vec3(0.0, -0.026, 0.108), face - vec3(0.0, -0.026, 0.108)) * 5200.0) * 0.45;
    warm += smoothstep(0.066, 0.08, face.x) * step(length(face), 0.12) * 0.7;
    warm += (smoothstep(0.2, 0.09, distance(vBind, uHands[0])) + smoothstep(0.2, 0.09, distance(vBind, uHands[1]))) * 0.35;
    base *= mix(vec3(1.0), vec3(1.04, 0.86, 0.8), warm);
    base *= 0.96 + 0.08 * cloud(vBind * 42.0);
    rough = 0.52;
    if (length(face) < 0.16) {
      // Lippen
      vec2 m = face.xy - vec2(0.0, -0.0585);
      float lips = smoothstep(1.0, 0.72, length(m / vec2(0.022, 0.0108 - face.x * 0.2))) * step(0.06, face.z);
      base = mix(base, base * vec3(0.86, 0.52, 0.47), lips * 0.75);
      float slit = smoothstep(0.0013, 0.0004, abs(m.y + 0.0002 - face.x * face.x * 4.0)) * smoothstep(0.021, 0.016, face.x) * step(0.06, face.z);
      base *= 1.0 - slit * 0.55;
      // Augenbrauen und Wimpern der geschlossenen Augen
      vec2 e = face.xy - vec2(0.0305, 0.0);
      float brow = smoothstep(0.0036, 0.0018, abs(e.y - 0.0222 - 0.003 * cos((e.x - 0.004) * 105.0)) + max(0.0, e.x) * 0.06);
      brow *= smoothstep(0.021, 0.013, abs(e.x)) * step(0.045, face.z);
      base = mix(base, toLinear(uHair) * 1.5, brow * 0.82);
      float lash = smoothstep(0.0017, 0.0006, abs(e.y + 0.0092 - e.x * e.x * 22.0)) * smoothstep(0.0165, 0.012, abs(e.x)) * step(0.04, face.z);
      base = mix(base, toLinear(uHair), lash * 0.88);
    }
  } else if (hair) {
    base = toLinear(uHair) * 1.25;
    float strand = cloud(vec3(vBind.x * 420.0, vBind.y * 60.0, vBind.z * 60.0)) - 0.5;
    n = normalize(n + vec3(strand * 0.55, 0.0, strand * 0.2));
    base *= 0.85 + strand * 0.5;
    rough = 0.5;
  } else {
    base = toLinear(vMaterial < 1.5 ? uShirt : uShorts);
    // Feines Gewebe und leichte Unebenheiten im Stoff
    vec3 q = vBind * 900.0;
    float weave = sin(q.x + q.z) * sin(q.y) * 0.5;
    float near = smoothstep(3.6, 1.6, distance(uEye, vPos));
    base *= 1.0 + weave * 0.05 * near;
    // Falten: Rauschen, in Längsrichtung gestreckt. Am Hemd laufen sie schräg nach unten,
    // an den Shorts um die Hüfte herum zum Knie.
    bool top = vMaterial < 1.5;
    vec3 a = top ? vec3(vBind.x * 15.0 + vBind.y * 5.0, vBind.y * 5.5, vBind.z * 15.0) : vec3(vBind.x * 17.0, vBind.y * 8.0 + vBind.z * 9.0, vBind.z * 8.0 - vBind.y * 9.0);
    a += (cloud(vBind * 6.0) - 0.5) * 1.2;
    float ridge = smoothstep(0.25, 0.95, cloud(a * 0.8));
    float ridge2 = smoothstep(0.3, 0.9, cloud(a * 1.5 + 7.3));
    float amount = top ? mix(0.55, 1.0, smoothstep(1.32, 1.05, vBind.y)) : 0.85;
    float fold = (ridge * 0.0095 + ridge2 * 0.0022) * amount;
    // Naht am Saum
    for (int i = 0; i < 5; i++) {
      vec3 h = vBind - uHemAt[i].xyz;
      float up = -dot(h, uHemDir[i]);
      if (length(h + uHemDir[i] * up) > uHemAt[i].w * 1.25 || (i > 2) == top) continue;
      fold -= 0.0011 * smoothstep(0.0022, 0.0004, abs(up - 0.017));
      fold *= smoothstep(-0.02, 0.05, up);
    }
    vec3 px = dFdx(vPos), py = dFdy(vPos);
    vec3 r1 = cross(py, n), r2 = cross(n, px);
    float det = dot(px, r1);
    vec3 slope = sign(det) * (dFdx(fold) * r1 + dFdy(fold) * r2);
    n = normalize(abs(det) * n - slope);
    base *= 0.95 + 0.07 * smoothstep(0.0, 0.009, fold);
    rough = 0.86;
  }

  vec3 sun = uSun;
  float nl = dot(n, sun);
  float lit = sunlight(vLight, 5.0);
  float nv = max(dot(n, v), 0.0);
  float edge = pow(1.0 - nv, 4.0);

  vec3 sunColor = vec3(1.0, 0.945, 0.87) * 2.2;
  vec3 sky = vec3(0.95, 0.95, 0.96) * 0.8;
  vec3 floorLight = mix(uGround, uMat, 0.55) * 0.5;
  // In Falten wird es dunkler, aber nicht grau: Dort spiegelt sich die eigene Farbe.
  vec3 shade = mix(vec3(open), sqrt(vec3(open)) , base * 0.75);
  vec3 ambient = mix(floorLight, sky, n.y * 0.5 + 0.5) * shade;

  vec3 light;
  if (skin) {
    // Licht dringt in die Haut ein: weicher, rötlicher Übergang in den Schatten
    vec3 wrap = clamp((vec3(nl) + vec3(0.34, 0.2, 0.15)) / vec3(1.34, 1.2, 1.15), 0.0, 1.0);
    vec3 soft = mix(vec3(lit), sqrt(vec3(lit)) , vec3(0.36, 0.14, 0.08));
    light = wrap * soft * sunColor * mix(vec3(1.0), shade, 0.35);
  } else {
    light = vec3(clamp((nl + 0.12) / 1.12, 0.0, 1.0) * lit) * sunColor * mix(vec3(1.0), shade, 0.35);
  }
  vec3 back = normalize(vec3(-sun.x * 0.6 + 0.35 * uFlipLight, 0.55, -1.0));
  float rim = pow(clamp(dot(n, back) * 0.5 + 0.5, 0.0, 1.0), 3.0) * 0.34 * open;

  vec3 result = base * (light + ambient + rim * vec3(1.0, 0.96, 0.9)) * 0.62;
  float gloss = shine(n, v, sun, rough) * max(nl, 0.0) * lit;
  if (skin) {
    result += vec3(0.032) * gloss * 1.7 + edge * vec3(0.10, 0.085, 0.07) * open;
  } else if (hair) {
    result += vec3(0.05, 0.036, 0.024) * gloss * 2.0 + edge * 0.03 * open;
  } else {
    // Flaum: Stoff wird zum Rand hin etwas heller
    result += base * pow(1.0 - nv, 2.5) * 0.5 * open + vec3(0.01) * gloss;
  }

  // Die gedehnte Stelle: ein Muskelstrang, der von innen leuchtet
  float t1, t2;
  float d1 = toLine(vBind, uGlowA, uGlowB, t1), d2 = toLine(vBind, uGlowB, uGlowC, t2) + 0.004;
  float join = max(0.04 - abs(d1 - d2), 0.0) / 0.04;
  float d = min(d1, d2) - join * join * 0.01;
  float along = t1 + t2;
  float width = mix(0.058, 0.046, clamp(along * 0.5, 0.0, 1.0));
  float g = smoothstep(width, width * 0.1, d) * uGlow;
  vec3 hot = toLinear(uGlowColor);
  result = mix(result, hot * (0.7 + 0.5 * nv), g * 0.85);
  result += hot * smoothstep(width * 1.9, width * 0.4, d) * uGlow * 0.16;

  // Sanfte Belichtung: Helles läuft weich aus
  result = result * (1.0 + result * 0.12) / (1.0 + result * 0.36);
  color = vec4(toScreen(result * 1.12), 1.0);
}`

const FLOOR_VERTEX = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNor;
uniform mat4 uView;
uniform mat4 uLightView;
uniform float uFlip;
out vec3 vPos;
out vec3 vNor;
out vec4 vLight;
void main() {
  vPos = aPos;
  vNor = aNor;
  vPos.x *= uFlip;
  vNor.x *= uFlip;
  vLight = uLightView * vec4(vPos + vNor * 0.004, 1.0);
  gl_Position = uView * vec4(vPos, 1.0);
}`

const FLOOR_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in vec3 vPos;
in vec3 vNor;
in vec4 vLight;
out vec4 color;
${LIGHT}
uniform sampler2D uOpen;
uniform vec4 uField;
uniform vec3 uGround, uMat;
uniform float uIsMat;
uniform float uFlipIn;
uniform float uMix2;
void main() {
  vec3 n = normalize(vNor);
  vec2 q = (vec2(vPos.x * uFlipIn, vPos.z) - uField.xy) / uField.z;
  float open = 1.0;
  if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) {
    vec2 o = texture(uOpen, q).rg;
    open = mix(o.r, o.g, uMix2);
    vec2 e = smoothstep(vec2(0.0), vec2(0.14), q) * smoothstep(vec2(1.0), vec2(0.86), q);
    open = mix(1.0, open, e.x * e.y);
  }
  float lit = sunlight(vLight, 11.0);
  if (uIsMat > 0.5) {
    vec3 base = toLinear(uMat);
    float rib = 0.5 + 0.5 * sin(vPos.x * 520.0);
    float far = smoothstep(1.6, 4.5, 1.0 / max(fwidth(vPos.x * 82.0), 0.0001));
    base *= 1.0 - rib * 0.045 * far;
    float up = clamp(dot(n, uSun), 0.0, 1.0);
    vec3 result = base * (vec3(1.0, 0.94, 0.85) * up * lit * 0.74 + vec3(0.98, 0.95, 0.92) * open * open * (0.36 + 0.1 * n.y));
    color = vec4(toScreen(result), 1.0);
    return;
  }
  // Der Boden hat genau die Farbe der Seite. Nur der Schatten liegt darauf.
  float r = length(vPos.xz - vec2(0.0, 0.1));
  float fade = smoothstep(1.75, 0.7, r);
  float dark = mix(1.0, mix(0.72, 1.0, lit), fade) * mix(1.0, mix(0.5, 1.0, open), fade);
  vec3 tint = mix(vec3(0.62, 0.42, 0.28), vec3(1.0), dark);
  color = vec4(toScreen(toLinear(uGround) * mix(tint, vec3(dark), 0.25)), 1.0);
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

/** Matte mit runden Ecken und einer kleinen Kante, dazu die Bodenfläche */
function floorMesh() {
  const half: [number, number] = [0.33, 0.93]
  const mid = 0.09
  const radius = 0.035
  const ring: { x: number; z: number; nx: number; nz: number }[] = []
  for (const [sx, sz, from] of [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]])
    for (let i = 0; i <= 8; i++) {
      const a = ((from + (i / 8) * 90) * Math.PI) / 180
      ring.push({
        x: sx * (half[0] - radius) + Math.cos(a) * radius,
        z: mid + sz * (half[1] - radius) + Math.sin(a) * radius,
        nx: Math.cos(a),
        nz: Math.sin(a),
      })
    }
  const data: number[] = []
  const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => data.push(x, y, z, nx, ny, nz)
  const low = -0.009
  const bevel = 0.004
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]
    const inner = (p: typeof a) => [p.x - p.nx * bevel, p.z - p.nz * bevel] as const
    const [ax, az] = inner(a)
    const [bx, bz] = inner(b)
    put(0, 0, mid, 0, 1, 0)
    put(bx, 0, bz, 0, 1, 0)
    put(ax, 0, az, 0, 1, 0)
    const up = 0.6
    const wall = (p: typeof a, x: number, y: number, z: number, u: number) => put(x, y, z, p.nx, u, p.nz)
    wall(a, ax, 0, az, up * 3)
    wall(b, bx, 0, bz, up * 3)
    wall(a, a.x, -bevel, a.z, up)
    wall(b, bx, 0, bz, up * 3)
    wall(b, b.x, -bevel, b.z, up)
    wall(a, a.x, -bevel, a.z, up)
    wall(a, a.x, -bevel, a.z, 0)
    wall(b, b.x, -bevel, b.z, 0)
    wall(a, a.x, low, a.z, 0)
    wall(b, b.x, -bevel, b.z, 0)
    wall(b, b.x, low, b.z, 0)
    wall(a, a.x, low, a.z, 0)
  })
  const mat = data.length / 6
  const s = 7
  for (const [x, z] of [[-s, -s], [-s, s], [s, s], [-s, -s], [s, s], [s, -s]]) put(x, low, z, 0, 1, 0)
  return { data: new Float32Array(data), mat, all: data.length / 6 }
}

const rgb = (text: string): Vec => {
  const m = /^#([0-9a-f]{6})$/i.exec(text.trim())
  const n = m ? parseInt(m[1], 16) : 0x888888
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

const COLORS = {
  uSkin: '--wn-skin',
  uShirt: '--wn-shirt',
  uShorts: '--wn-shorts',
  uHair: '--wn-ink',
  uGlowColor: '--wn-glow',
  uGround: '--wn-cream',
  uMat: '--wn-body-mat',
}

/** Bereitet alles zum Zeichnen vor. Liefert null, wenn das Gerät kein WebGL 2 kann. */
export function createScene(canvas: HTMLCanvasElement, model: Model): Scene | null {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' })
  if (!gl) return null
  const { head } = model
  const body = build(gl, BODY_VERTEX, BODY_FRAGMENT)
  const cast = build(gl, SHADOW_VERTEX, SHADOW_FRAGMENT)
  const floor = build(gl, FLOOR_VERTEX, FLOOR_FRAGMENT)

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
  buffer(gl.ELEMENT_ARRAY_BUFFER, model.index)

  const ground = floorMesh()
  const floorArray = gl.createVertexArray()
  gl.bindVertexArray(floorArray)
  buffer(gl.ARRAY_BUFFER, ground.data)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0)
  gl.enableVertexAttribArray(1)
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12)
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
  texture(0, gl.NEAREST)
  const texels = model.keys.length / 4
  const rows = Math.ceil(texels / WIDTH)
  const filled = new Uint8Array(WIDTH * rows * 4)
  filled.set(model.keys)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, WIDTH, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, filled)

  const openMap = texture(1, gl.LINEAR)
  const cells = head.ground.cells
  const pair = new Uint8Array(cells * cells * 2)
  let pairKey = -1

  const depth = texture(2, gl.LINEAR)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW, SHADOW, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE)
  const shadow = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadow)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0)
  gl.drawBuffers([gl.NONE])
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)

  const style = getComputedStyle(canvas)
  const colors = Object.entries(COLORS).map(([name, v]) => [name, rgb(style.getPropertyValue(v))] as const)

  // Feste Punkte am Körper, in der Haltung, in der das Netz gebaut ist
  const bindAt = (bone: (typeof BONES)[number], rest: Vec): Vec =>
    toWorld(model.bind[BONES.indexOf(bone)], sub(rest, JOINT[bone]))
  // Der Hüftbeuger der linken Seite: von der Leiste über die Hüfte bis zur Mitte des Oberschenkels
  const glowA = bindAt('pelvis', [0.1, 0.975, 0.105])
  const glowB = bindAt('thighL', [0.108, 0.88, 0.085])
  const glowC = bindAt('thighL', [0.106, 0.745, 0.085])
  const face = bindAt('head', [0, 1.6425, -0.01])
  const hands = [...bindAt('handL', [0.182, 0.78, -0.018]), ...bindAt('handR', [-0.182, 0.78, -0.018])]
  const hemAt = head.hems.flatMap((h) => [...bindAt(h.bone, h.at), h.radius])
  const hemDir = head.hems.flatMap((h) => qRot(model.bind[BONES.indexOf(h.bone)].q, h.dir))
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

  const useBody = (p: typeof body, view: View, key: number, mix: number, matrix: Mat4) => {
    gl.useProgram(p.program)
    gl.uniform4fv(p.at('uBones'), bones)
    gl.uniform1i(p.at('uKeys'), 0)
    gl.uniform2i(p.at('uKey'), key, Math.min(key + 1, head.keys.length - 1))
    gl.uniform1f(p.at('uMix'), mix)
    gl.uniform1i(p.at('uCount'), head.points)
    gl.uniform4f(p.at('uBox'), head.lo[0], head.lo[1], head.lo[2], head.span)
    gl.uniform1f(p.at('uReach'), head.reach)
    gl.uniform1f(p.at('uBreath'), view.breath)
    gl.uniform1f(p.at('uFlip'), view.mirrored ? -1 : 1)
    gl.uniformMatrix4fv(p.at('uView'), false, matrix)
    gl.bindVertexArray(bodyArray)
  }

  return {
    draw(view) {
      const ratio = Math.min(MAX_RATIO, window.devicePixelRatio || 1)
      const w = Math.round(canvas.clientWidth * ratio)
      const h = Math.round(canvas.clientHeight * ratio)
      if (w === 0 || h === 0 || gl.isContextLost()) return
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      setBones(view.body)
      let key = head.keys.length - 2
      while (key > 0 && head.keys[key] > view.way) key--
      const mix = clamp01((view.way - head.keys[key]) / (head.keys[key + 1] - head.keys[key]))

      if (pairKey !== key) {
        const size = cells * cells
        for (let i = 0; i < size; i++) {
          pair[i * 2] = model.ground[key * size + i]
          pair[i * 2 + 1] = model.ground[(key + 1) * size + i]
        }
        gl.activeTexture(gl.TEXTURE1)
        gl.bindTexture(gl.TEXTURE_2D, openMap)
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, cells, cells, 0, gl.RG, gl.UNSIGNED_BYTE, pair)
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
        pairKey = key
      }

      const a = (view.around * Math.PI) / 180
      const b = (view.above * Math.PI) / 180
      const target: Vec = [view.target[0] * (view.mirrored ? -1 : 1), view.target[1], view.target[2]]
      const eye = add(target, mul([Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)], view.distance))
      const camera = matMul(perspective(26, w / h, 0.3, 30), lookAt(eye, target))
      // Das Hauptlicht steht vorn über der Figur und wandert nur wenig mit dem Blick mit.
      // Auf der zweiten Seite kommt es wie die Figur seitenverkehrt.
      const flip = view.mirrored ? -1 : 1
      const turn = 0.6 * Math.sin(a * flip) - 0.55
      const sun = unit([Math.sin(turn) * 0.75 * flip, 1.0, Math.cos(turn) * 0.75])
      const middle: Vec = [0, 0.45, 0.1]
      const lamp = matMul(ortho(1.12, 0.5, 6), lookAt(add(middle, mul(sun, 3)), middle))

      gl.enable(gl.DEPTH_TEST)
      gl.disable(gl.CULL_FACE)
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadow)
      gl.viewport(0, 0, SHADOW, SHADOW)
      gl.clear(gl.DEPTH_BUFFER_BIT)
      useBody(cast, view, key, mix, lamp)
      gl.drawElements(gl.TRIANGLES, model.index.length, gl.UNSIGNED_INT, 0)

      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(0, 0, w, h)
      const cream = colors.find(([name]) => name === 'uGround')![1]
      gl.clearColor(cream[0], cream[1], cream[2], 1)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)

      const shared = (p: typeof body) => {
        gl.uniform1i(p.at('uShadow'), 2)
        gl.uniform1f(p.at('uTexel'), 1 / SHADOW)
        gl.uniform3fv(p.at('uSun'), sun)
        gl.uniformMatrix4fv(p.at('uLightView'), false, lamp)
        for (const [name, value] of colors) gl.uniform3fv(p.at(name), value)
      }
      useBody(body, view, key, mix, camera)
      shared(body)
      gl.uniform3fv(body.at('uEye'), eye)
      gl.uniform3fv(body.at('uGlowA'), glowA)
      gl.uniform3fv(body.at('uGlowB'), glowB)
      gl.uniform3fv(body.at('uGlowC'), glowC)
      gl.uniform1f(body.at('uGlow'), view.glow)
      gl.uniform1f(body.at('uFlipLight'), flip)
      gl.uniform3fv(body.at('uFace'), face)
      gl.uniform3fv(body.at('uHands'), hands)
      gl.uniform4fv(body.at('uHemAt'), hemAt)
      gl.uniform3fv(body.at('uHemDir'), hemDir)
      gl.drawElements(gl.TRIANGLES, model.index.length, gl.UNSIGNED_INT, 0)

      gl.useProgram(floor.program)
      shared(floor)
      gl.uniformMatrix4fv(floor.at('uView'), false, camera)
      gl.uniform1f(floor.at('uFlip'), view.mirrored ? -1 : 1)
      gl.uniform1f(floor.at('uFlipIn'), view.mirrored ? -1 : 1)
      gl.uniform1i(floor.at('uOpen'), 1)
      gl.uniform1f(floor.at('uMix2'), mix)
      gl.uniform4f(floor.at('uField'), head.ground.x0, head.ground.z0, head.ground.size, 0)
      gl.bindVertexArray(floorArray)
      gl.uniform1f(floor.at('uIsMat'), 1)
      gl.drawArrays(gl.TRIANGLES, 0, ground.mat)
      gl.uniform1f(floor.at('uIsMat'), 0)
      gl.drawArrays(gl.TRIANGLES, ground.mat, ground.all - ground.mat)
      gl.bindVertexArray(null)
    },
    dispose() {
      for (const p of [body, cast, floor]) gl.deleteProgram(p.program)
      for (const b of buffers) gl.deleteBuffer(b)
      for (const t of textures) gl.deleteTexture(t)
      gl.deleteFramebuffer(shadow)
      // Den Speicher der Grafikeinheit erst freigeben, wenn das Feld wirklich weg ist.
      window.setTimeout(() => {
        if (!canvas.isConnected) gl.getExtension('WEBGL_lose_context')?.loseContext()
      })
    },
  }
}
