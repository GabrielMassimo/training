// Zeichnet den Baum mit WebGL 2 wie einen modernen Holzschnitt: flache, abgestufte Töne, feine braune
// Konturen, weiche Verläufe und ein wenig Papierkorn. Ohne Zusatzbibliothek und ohne Bilddatei.
// Die Form kommt aus src/tree/grow.ts und src/tree/pot.ts, die Farben aus src/walnut.css.
//
// Die Konturen entstehen ohne eigenen Durchgang: Jede Form wird zuerst etwas größer und ein Stück weiter
// hinten in der Farbe der Linie gemalt. So steht eine Linie nur dort, wo dahinter wirklich etwas
// anderes liegt, also um eine Blattwolke herum und nicht um jedes einzelne Blatt.
// Der Hintergrund bleibt durchsichtig, das Bild läuft ohne Rand in die Seite aus.

import { add, clamp01, lookAt, matMul, mul, ortho, perspective, sub, unit, type Vec } from '../body/math.ts'
import { build, settle, type Program } from '../gl.ts'
import { potOf, viewOf, type Tree } from './grow.ts'
import { BOARD, SOIL, vessel } from './pot.ts'

export interface Season {
  /** Schnee auf Laub, Holz, Moos und Schale, 0 bis 1 */
  snow: number
  /** Wie frisch das Laub ist, 0 bis 1 */
  fresh: number
  /** Anteil der kupfernen Blätter, 0 bis 1 */
  copper: number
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
  /** Wie tief der neue Trieb seinen Ast gerade drückt */
  weight: number
  loose: Loose[]
}

export interface Scene {
  /** Setzt einen anderen Baum ein */
  plant: (tree: Tree) => void
  season: (season: Season) => void
  /** Liest die Farben neu, wenn sich die Tageszeit geändert hat. */
  recolor: () => void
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
/** Höchstens so viele Teile schweben gleichzeitig. */
export const MOST_LOOSE = 18
/** Bis zu so vielen Trieben sind die Blätter im Bild groß genug für die feine und danach für die mittlere Form. */
const FINE_LEAVES = 34
const GOOD_LEAVES = 130

const NOISE = /* glsl */ `
// Der Zufall rechnet mit ganzen Zahlen. Mit Brüchen rundet jede Grafikeinheit anders, und es gäbe Risse.
uint stir(uint n) { n = (n ^ (n >> 15)) * 0x85ebca6bu; n = (n ^ (n >> 13)) * 0xc2b2ae35u; return n ^ (n >> 16); }
float dice(vec2 p) { ivec2 i = ivec2(p); return float(stir(uint(i.x) * 0x9e3779b1u + uint(i.y) * 0x27d4eb2fu + 77u) >> 8) / 16777215.0; }
float soft(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(dice(i), dice(i + vec2(1, 0)), f.x), mix(dice(i + vec2(0, 1)), dice(i + vec2(1, 1)), f.x), f.y);
}
float dice3(vec3 p) { ivec3 i = ivec3(p); return float(stir(uint(i.x) * 0x9e3779b1u + uint(i.y) * 0x27d4eb2fu + uint(i.z) * 0x165667b1u + 5u) >> 8) / 16777215.0; }
float soft3(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(dice3(i), dice3(i + vec3(1, 0, 0)), f.x), mix(dice3(i + vec3(0, 1, 0)), dice3(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(dice3(i + vec3(0, 0, 1)), dice3(i + vec3(1, 0, 1)), f.x), mix(dice3(i + vec3(0, 1, 1)), dice3(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
`

/** Gemeinsam für alles, was wächst: Wind, Gewicht des neuen Triebs und der Weg ins Bild */
const WORLD = /* glsl */ `
uniform mat4 uView;
uniform vec3 uEye;
uniform vec2 uScreen;
uniform float uTime, uWind, uGrown, uBlooms, uLine, uBack, uFoot, uDense, uShine;
/** Wo der neue Trieb sitzt und wie tief er seinen Ast drückt */
uniform vec4 uWeight;
vec3 alive(vec3 p) {
  float h = max(p.y - uFoot, 0.0);
  float a = sin(uTime * 0.83 + p.x * 1.7) * 0.6 + sin(uTime * 0.47 + p.z * 2.3 + 1.0) * 0.4;
  float b = sin(uTime * 0.71 + p.x * 2.1 + 2.0);
  vec3 q = p + vec3(a * 0.008, b * 0.0022, b * 0.005) * uWind * h * (0.4 + h);
  vec3 d = p - uWeight.xyz;
  q.y -= uWeight.w * exp(-dot(d, d) * 7.0) * smoothstep(0.0, 0.2, h);
  return q;
}
/** In der Farbe der Linie: in alle Richtungen um uLine Bildpunkte größer und etwas weiter hinten */
vec4 place(vec3 p, vec3 away, float line) {
  vec4 at = uView * vec4(p, 1.0);
  if (uLine <= 0.0) return at;
  vec4 to = uView * vec4(p + away * 0.02, 1.0);
  vec2 way = (to.xy / to.w - at.xy / at.w) * uScreen;
  way /= max(length(way), 0.0001);
  vec4 far = uView * vec4(p + normalize(p - uEye) * uBack, 1.0);
  vec2 xy = at.xy / at.w + way * uLine * line * 2.0 / uScreen;
  return vec4(xy * far.w, far.zw);
}
`

const LIGHT = /* glsl */ `
uniform highp sampler2DShadow uShadow;
uniform mat4 uLamp;
uniform vec3 uSun;
/** Wie viel Licht ankommt, weich über mehrere Stellen gemittelt */
#ifdef CAST
float sunlight(vec3 p, float spread) { return 1.0; }
#else
float sunlight(vec3 p, float spread) {
  vec3 s = (uLamp * vec4(p, 1.0)).xyz * 0.5 + 0.5;
  float sum = 0.0;
  for (int i = 0; i < 6; i++) {
    float r = sqrt((float(i) + 0.5) / 6.0) * spread;
    float a = float(i) * 2.399963;
    sum += texture(uShadow, vec3(s.xy + vec2(cos(a), sin(a)) * r, s.z - 0.002));
  }
  return sum / 6.0;
}
#endif
`

/** Flache Töne mit einer schmalen, weichen Kante dazwischen, dazu das Korn des Papiers */
const PRINT = /* glsl */ `
uniform float uPx;
uniform vec3 uPaper, uInk, uSnowTone, uFrost;
uniform float uSnow;
vec3 ramp(vec3 c[5], float tone) {
  float x = clamp(tone, 0.0, 0.999) * 4.0;
  int i = int(x);
  float f = smoothstep(0.32, 0.68, fract(x));
  return i == 0 ? mix(c[0], c[1], f) : i == 1 ? mix(c[1], c[2], f) : i == 2 ? mix(c[2], c[3], f) : mix(c[3], c[4], f);
}
vec3 printed(vec3 c, float much) {
  vec2 p = gl_FragCoord.xy / uPx;
  float g = soft(p * 1.1) * 0.55 + soft(p * 2.7 + 3.7) * 0.45;
  return mix(c, uPaper, much * smoothstep(0.5, 0.92, g));
}
`

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
/** Läuft von einem Wert bis zu einem kleineren aus. smoothstep selbst darf man nicht verkehrt herum benutzen. */
float fade(float from, float to, float x) { return 1.0 - smoothstep(to, from, x); }
`

const WOOD_VERTEX = /* glsl */ `${HEAD}
layout(location = 0) in vec3 aFrom;
layout(location = 1) in vec3 aSpot;
layout(location = 2) in vec4 aNormal;
layout(location = 3) in vec4 aSkin;
${WORLD}
out vec3 vPos;
out vec3 vNormal;
out vec4 vSkin;
void main() {
  vec3 n = normalize(aNormal.xyz);
  // Ein neuer Ast streckt sich mit dem Baum, der Stiel einer neuen Blüte erst mit ihr.
  float g = aNormal.w > 0.75 ? smoothstep(0.0, 0.3, uBlooms) : uGrown;
  vPos = alive(mix(aFrom, aSpot, g));
  vNormal = n;
  vSkin = aSkin;
  float line = mix(0.55, 1.0, smoothstep(0.002, 0.02, aSkin.y));
  gl_Position = place(vPos, n, aNormal.w > 0.25 ? line * smoothstep(0.02, 0.3, g) : line);
}`

const WOOD_FRAGMENT = /* glsl */ `${HEAD}
in vec3 vPos;
in vec3 vNormal;
in vec4 vSkin;
out vec4 color;
${NOISE}
${LIGHT}
${PRINT}
uniform vec3 uBark[3];
uniform vec3 uStem;
uniform float uLine, uYouth, uFoot;
void main() {
  if (uLine > 0.0) { color = vec4(uInk, 1.0); return; }
  vec3 n = normalize(vNormal);
  float thick = vSkin.y;
  float lit = sunlight(vPos + n * 0.008, 0.006);
  float tone = dot(n, uSun) * 0.5 + 0.5;
  tone = tone * 0.95 - (1.0 - lit) * 0.24;
  // Die Rinde ist nicht glatt: Der Rand zwischen zwei Tönen folgt ihr.
  float big = smoothstep(0.012, 0.05, thick);
  vec3 q = vec3(vSkin.zw * (1.1 + thick * 26.0), vSkin.x * 7.0);
  float rough = soft3(q * vec3(1.6, 1.6, 1.0)) - 0.5;
  tone += rough * 0.34 * big;
  float dark = smoothstep(0.36, 0.42, tone), light = smoothstep(0.6, 0.8, tone);
  vec3 c = mix(uBark[0], uBark[1], dark);
  c = mix(c, uBark[2], light);
  // Junge Triebe sind grün und verholzen von unten her.
  float green = uYouth * fade(0.016, 0.004, thick);
  c = mix(c, mix(uStem * 0.72, mix(uStem, uPaper, 0.18 * light), dark), green);
  // Ein paar Striche entlang des Stamms, wie mit dem Messer geschnitten
  float s1 = soft3(q * vec3(2.3, 2.3, 0.62) + 7.0), s2 = soft3(q * vec3(4.4, 4.4, 1.3) + 19.0);
  float w = fwidth(s1) * 0.9 + 0.016;
  float cut = fade(w, w * 0.25, abs(s1 - 0.5)) * smoothstep(0.35, 0.62, s2);
  c = mix(c, uInk, cut * big * 0.72 * (1.0 - light * 0.35));
  // Unten am Stamm wird der Ton dunkler, weich verlaufend
  c = mix(c, uBark[0], 0.35 * fade(0.09, 0.0, vPos.y - uFoot) * big);
  float cover = smoothstep(1.05, 1.1, n.y + soft3(vPos * vec3(30.0, 20.0, 30.0)) * 0.42 * uSnow) * smoothstep(0.004, 0.009, thick);
  c = mix(c, uSnowTone, cover);
  color = vec4(printed(c, 0.12), 1.0);
}`

/** Ein Blatt: Der Ansatz sitzt am Zweig, die beiden Hälften sind in der Mitte leicht gefaltet. */
const LEAF_VERTEX = /* glsl */ `${HEAD}
layout(location = 0) in vec2 aShape;
layout(location = 1) in vec4 iFrom;
layout(location = 2) in vec4 iSpot;
layout(location = 3) in vec4 iAxis;
layout(location = 4) in vec4 iFace;
layout(location = 5) in vec4 iLit;
layout(location = 6) in vec4 iLook;
${WORLD}
${LIGHT}
uniform float uLeaves, uCloud;
/** Blütenblätter in der Luft sind gewölbt statt in der Mitte gefaltet. */
uniform float uPetal;
out vec2 vShape;
out float vTone;
out float vSide;
flat out vec4 vLook;
flat out float vCold;
flat out float vShine;
out float vUp;
void main() {
  // Neue Blätter gehen nacheinander auf: erst zusammengefaltet und klein, dann mit etwas Schwung offen.
  float open = 1.0, flatness = 1.0;
  if (iLit.w >= 0.0) {
    float t = clamp((uLeaves - iLit.w * 0.62) / 0.38, 0.0, 1.0);
    float b = t - 1.0;
    open = t <= 0.0 ? 0.0 : 1.0 + 2.1 * b * b * b + 1.1 * b * b;
    flatness = smoothstep(0.1, 0.9, t);
  }
  vec4 spot = mix(iFrom, iSpot, uGrown);
  // Beim Wachsen ist der neue Trieb größer und heller. Im alten Baum fände man ihn sonst nicht.
  vShine = iLit.w >= 0.0 ? uShine : 0.0;
  float size = spot.w * open * (1.0 + 0.4 * vShine * uDense);
  vec3 axis = normalize(iAxis.xyz), face = normalize(iFace.xyz);
  // In der Wolke dreht sich jedes Blatt ein wenig zum Betrachter, sonst sähe man viele nur als Strich.
  face += normalize(uEye - spot.xyz) * 0.55 * uCloud;
  face = normalize(face - axis * dot(axis, face));
  vec3 right = cross(axis, face);
  float move = sin(uTime * 1.9 + iFace.w * 9.0 + spot.x * 5.0) * 0.6 + sin(uTime * 3.1 + iFace.w * 23.0) * 0.4;
  face = normalize(face + right * move * 0.07 * uWind + axis * 0.03 * uWind * move);
  axis = normalize(axis + face * move * 0.035 * uWind);
  right = cross(axis, face);
  float x = aShape.x * iLook.z * 1.8, y = aShape.y;
  float fold = mix(1.6, 0.34, flatness), bend = iAxis.w;
  // Im Büschel stecken die Stiele in der Mitte, sonst klaffte dort ein Loch.
  vec3 base = alive(spot.xyz) - axis * size * 0.13 * uCloud;
  float curl = mix(abs(x) * fold, x * x * 1.7, uPetal);
  vec3 p = base + (axis * y + right * x * mix(0.35, 1.0, flatness) + face * (curl - bend * y * y)) * size;
  vec3 middle = base + (axis * y * 0.98 + axis * 0.01 + face * (-bend * y * y)) * size;
  vec3 away = uLine > 0.0 ? normalize(p - (base + axis * size * 0.45) + right * aShape.x * size) : axis;
  gl_Position = size < 0.0002 ? vec4(2.0, 2.0, 2.0, 1.0) : place(p, away, mix(1.0, 0.62, uCloud));

  // Licht und Schatten gelten für das ganze Blatt: Jedes ist eine flache Farbfläche.
  vec3 lit = normalize(iLit.xyz);
  float own = dot(face, uSun);
  float wide = dot(lit, uSun) * 0.5 + 0.5;
  float free = sunlight(base + axis * size * 0.4 + uSun * (0.05 + size * 0.3), 0.012);
  float cloudy = wide * wide * 0.62 + iLook.y * 0.34 - (1.0 - free) * 0.3 + (iFace.w * 0.5) * 0.2 + own * 0.1;
  float single = 0.44 + 0.3 * own - (1.0 - free) * 0.16 + iFace.w * 0.05;
  vTone = mix(single, cloudy, uCloud);
  if (dot(face, uEye - p) < 0.0) vTone -= 0.1 * (1.0 - uCloud);
  vSide = dot(right, uSun) * mix(0.3, 0.12, uCloud);
  vShape = vec2(aShape.x, y);
  vUp = (p.y - base.y - axis.y * size * 0.5) / max(size, 0.0001);
  vLook = iLook;
  vCold = smoothstep(0.35, 0.75, lit.y) * free * smoothstep(0.45, 0.8, iLook.y);
}`

const LEAF_FRAGMENT = /* glsl */ `${HEAD}
in vec2 vShape;
in float vTone;
in float vSide;
flat in vec4 vLook;
flat in float vCold;
flat in float vShine;
in float vUp;
out vec4 color;
${NOISE}
${PRINT}
uniform vec3 uLeaf[5];
uniform vec3 uYoung[5];
uniform vec3 uCopper[3];
uniform vec3 uStem;
uniform float uLine, uCopperShare, uCloud, uDense, uVeins;
/** Schwebt das Blatt allein, bekommt es seine Farbe von hier. */
uniform vec4 uTint;
void main() {
  if (uLine > 0.0) { color = vec4(mix(mix(uInk, uLeaf[0], 0.45), uTint.rgb * 0.7, uTint.a), 1.0); return; }
  float y = vShape.y, x = vShape.x;
  float half_ = x > 0.0 ? 1.0 : -1.0;
  float tone = vTone + half_ * vSide + (y - 0.5) * mix(0.16, 0.12, uCloud);
  vec3 c = ramp(uLeaf, tone);
  c = mix(c, ramp(uYoung, tone + 0.1 + 0.08 * uCloud), vLook.x);
  if (vLook.w < uCopperShare) c = mix(uCopper[0], mix(uCopper[1], uCopper[2], smoothstep(0.5, 0.75, tone)), smoothstep(0.2, 0.4, tone));
  c = mix(c, uYoung[4], vShine * (0.25 + 0.4 * uDense) * smoothstep(0.1, 0.5, tone));
  c = mix(c, uTint.rgb * (0.9 + 0.2 * y), uTint.a);
  // Mittelrippe und Adern, nur an großen Blättern
  if (uVeins > 0.0) {
    float w = fwidth(x);
    float rib = fade(0.007 + w, 0.007, abs(x)) * fade(0.98, 0.7, y);
    float v = fract((y - abs(x) * 0.95) * 6.5);
    float vw = fwidth(y) * 6.5;
    float vein = fade(0.05 + vw, 0.05, abs(v - 0.5)) * smoothstep(0.16, 0.24, y) * fade(0.92, 0.7, y) * 0.4;
    vec3 pale = mix(ramp(uLeaf, tone + 0.34), ramp(uYoung, tone + 0.34), vLook.x);
    c = mix(c, pale, max(rib * 0.9, vein) * uVeins * (1.0 - uTint.a));
  }
  // Der Stiel hat die Farbe des Zweigs.
  c = mix(uStem * 0.8, c, max(smoothstep(0.12, 0.17, y), step(uVeins, 0.0)));
  // Schnee liegt nur oben auf der Wolke und dort auf der oberen Seite jedes Blatts, die Spitzen schauen heraus.
  // Einzelne große Blätter junger Pflanzen bleiben frei, dort sähe er wie ein Fleck aus.
  float edge = soft(vShape * vec2(11.0, 6.0) + vLook.w * 40.0) - 0.5;
  float far = 0.5 + 0.55 * (1.0 - uDense) - vCold * (0.3 + 0.24 * uSnow) - vUp * 0.62 - edge * 0.22;
  float width = fwidth(far) + 0.004;
  float cover = fade(width, -width, far) * step(0.01, uSnow) * (1.0 - vShine);
  c = mix(c, mix(uSnowTone, uFrost, fade(0.62, 0.4, tone)), cover);
  color = vec4(printed(c, 0.1), 1.0);
}`

/** Die Polster unter den Blättern: dunkle Tiefe, damit man nicht durch eine Wolke hindurchsieht */
const PAD_VERTEX = /* glsl */ `${HEAD}
layout(location = 0) in vec3 aShape;
layout(location = 1) in vec4 iFrom;
layout(location = 2) in vec4 iSpot;
${WORLD}
${LIGHT}
uniform float uLeaves;
out float vTone;
out vec3 vSpot;
void main() {
  vec4 spot = mix(iFrom, iSpot, uGrown);
  // Das Polster des neuen Triebs kommt erst, wenn Blätter davor sind.
  if (iFrom.w < 0.0001 && iSpot.w > 0.0) spot.w = iSpot.w * smoothstep(0.45, 1.0, uLeaves);
  vSpot = spot.xyz + aShape * spot.w;
  vec3 p = alive(spot.xyz) + aShape * vec3(1.0, 0.55, 1.0) * spot.w;
  vTone = dot(normalize(aShape * vec3(1.0, 1.8, 1.0)), uSun) * 0.5 + 0.5;
  gl_Position = spot.w < 0.0002 ? vec4(2.0, 2.0, 2.0, 1.0) : place(p, normalize(aShape), 0.6);
}`

const PAD_FRAGMENT = /* glsl */ `${HEAD}
in float vTone;
in vec3 vSpot;
out vec4 color;
${NOISE}
${PRINT}
uniform vec3 uLeaf[5];
uniform float uLine;
void main() {
  if (uLine > 0.0) { color = vec4(mix(uInk, uLeaf[0], 0.45), 1.0); return; }
  // Tupfen statt glatter Flächen, damit auch die Tiefe nach Laub aussieht
  float dabs = soft3(vSpot * vec3(62.0, 74.0, 62.0));
  color = vec4(printed(ramp(uLeaf, vTone * 0.22 + smoothstep(0.52, 0.6, dabs) * 0.17), 0.08), 1.0);
}`

const BLOOM_VERTEX = /* glsl */ `${HEAD}
layout(location = 0) in vec4 aPetal;
layout(location = 1) in vec4 iFrom;
layout(location = 2) in vec4 iSpot;
layout(location = 3) in vec4 iFace;
${WORLD}
out vec3 vPetal;
flat out float vRand;
void main() {
  bool fresh = iFrom.w < 0.0001 && iSpot.w > 0.0;
  float open = fresh ? uBlooms : 1.0;
  vec4 spot = mix(iFrom, iSpot, uGrown);
  float size = fresh ? iSpot.w * (0.72 * smoothstep(0.2, 0.45, open) + 0.28 * smoothstep(0.45, 1.0, open)) * (1.0 + uShine * uDense) : spot.w;
  // Jede Blüte dreht sich ein Stück zum Betrachter, von der Seite sähe man sie sonst nur als Strich.
  vec3 face = normalize(normalize(iFace.xyz) + normalize(uEye - spot.xyz) * 0.75);
  vec3 side = normalize(cross(abs(face.y) > 0.9 ? vec3(1, 0, 0) : vec3(0, 1, 0), face)), up = cross(face, side);
  float spin = iFace.w * 3.1;
  float lift = 0.42 * (1.0 - aPetal.z * 0.35);
  float a = aPetal.x + spin + aPetal.y / max(aPetal.z, 0.12);
  float r = length(aPetal.yz);
  vec3 out_ = side * cos(a) + up * sin(a);
  // Erst eine runde Knospe, in der sich die Blütenblätter oben berühren, dann klappen sie nach außen.
  float wide = smoothstep(0.42, 0.95, open);
  vec2 bud = vec2(0.36 * sin(min(r, 1.0) * 2.75), r * 0.95), flower = vec2(cos(lift), sin(lift) + aPetal.w) * r;
  vec2 shape = mix(bud, flower, wide);
  vec3 p = alive(spot.xyz) + (out_ * shape.x + face * shape.y) * size;
  vPetal = vec3(aPetal.y, aPetal.z, aPetal.w);
  vRand = iFace.w;
  gl_Position = size < 0.0002 ? vec4(2.0, 2.0, 2.0, 1.0) : place(p, out_ * r + face * 0.001, 0.75);
}`

const BLOOM_FRAGMENT = /* glsl */ `${HEAD}
in vec3 vPetal;
flat in float vRand;
out vec4 color;
${NOISE}
${PRINT}
uniform vec3 uBloom, uBloomDeep, uBloomCore;
uniform float uLine;
void main() {
  if (uLine > 0.0) { color = vec4(uBloomDeep * 0.82, 1.0); return; }
  float r = vPetal.y, x = vPetal.x;
  vec3 c = mix(mix(uBloom, uPaper, 0.42), uBloom, fade(1.0, 0.5, r));
  c = mix(c, uBloomDeep, fade(0.62, 0.12, r) * 0.85);
  // Zwischen zwei Blütenblättern liegt eine feine Linie.
  float wide = 0.62 * sqrt(max(r, 0.0)) * sqrt(max(1.06 - r, 0.0)) + 0.02;
  float w = fwidth(x) * 1.1;
  c = mix(c, uBloomDeep * 0.8, smoothstep(wide - w * 1.6, wide - w * 0.4, abs(x)) * 0.8);
  if (vPetal.z > 0.0) c = mix(uBloomCore, uBloomDeep, smoothstep(0.17, 0.23, r) * 0.5);
  color = vec4(printed(c, 0.06), 1.0);
}`

/** Wie hoch der Schnee auf dem Moos liegt: eine Wehe rechts hinten und ein schmaler Saum am Rand der Schale */
const DRIFT = /* glsl */ `
uniform float uSnow;
float drift(vec2 p) {
  vec2 q = p / vec2(0.47, 0.3);
  float t = length(q);
  return 1.02 * t + 0.1 * dot(q, vec2(0.86, -0.4)) + (soft(p * 6.0 + 31.0) - 0.5) * 0.62 + (soft(p * 17.0 + 5.0) - 0.5) * 0.14;
}
/** Ab hier liegt welcher. */
float snowline() { return 0.86 - 0.34 * uSnow; }
`

const VESSEL_VERTEX = /* glsl */ `${HEAD}
layout(location = 0) in vec3 aSpot;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in float aKind;
${WORLD}
${NOISE}
${DRIFT}
uniform float uPot;
out vec3 vPos;
out vec3 vRest;
out vec3 vNormal;
flat out int vKind;
void main() {
  vRest = aSpot;
  vPos = aSpot;
  // Der Schnee liegt etwas höher als das Moos.
  if (aKind > 1.5 && uSnow > 0.01) vPos.y += 0.02 * smoothstep(0.0, 0.2, drift(aSpot.xz) - snowline());
  vPos *= uPot;
  vNormal = aNormal;
  vKind = int(aKind + 0.5);
  gl_Position = place(vPos, aNormal, vKind == 2 ? 0.7 : 1.0);
}`

const VESSEL_FRAGMENT = /* glsl */ `${HEAD}
in vec3 vPos;
in vec3 vRest;
in vec3 vNormal;
flat in int vKind;
out vec4 color;
${NOISE}
${LIGHT}
${PRINT}
${DRIFT.replace('uniform float uSnow;', '')}
uniform vec3 uPotTone[3];
uniform vec3 uBoard[2];
uniform vec3 uMoss[2];
uniform vec3 uSoil;
uniform float uLine;
void main() {
  if (uLine > 0.0) { color = vec4(uInk, 1.0); return; }
  vec3 n = normalize(vNormal);
  float lit = sunlight(vPos + n * 0.012, vKind == 1 ? 0.012 : 0.008);
  float d = dot(n, uSun) * 0.5 + 0.5;
  vec3 c;
  if (vKind == 0) {
    // Gebrannter Ton: von oben nach unten dunkler, links ein ruhiger heller Schimmer
    float up = clamp((vRest.y - 0.02) / 0.12, 0.0, 1.0);
    float tone = d * 0.72 + up * 0.2 + (soft(vRest.xz * 9.0 + vRest.y * 14.0) - 0.5) * 0.1;
    c = mix(uPotTone[0], uPotTone[1], smoothstep(0.38, 0.66, tone));
    c = mix(c, uPotTone[2], smoothstep(0.74, 0.98, tone) * 0.8);
    if (vRest.y > 0.136) c = mix(c, uPotTone[2], 0.3 * d);
    c *= mix(0.8, 1.0, lit);
    // Eine eingeritzte Linie läuft um die Schale.
    float ring = abs(vRest.y - 0.112);
    c = mix(c, uPotTone[0] * 0.8, fade(0.0022 + fwidth(vRest.y), 0.0012, ring) * 0.55);
    float cold = smoothstep(1.02, 1.08, n.y + soft(vRest.xz * 6.0 + 5.0) * 0.55 * uSnow - 0.16) * step(0.158, vRest.y);
    c = mix(c, uSnowTone, cold);
  } else if (vKind == 1) {
    vec2 g = vRest.xz;
    float bend = soft(g * vec2(1.6, 4.0) + 3.0) * 0.07 + soft(vec2(g.x * 0.9, 1.0)) * 0.1;
    float lines = fract((g.y + bend) * 17.0 + vRest.y * 24.0);
    float vein = fade(0.16, 0.02, abs(lines - 0.5)) * soft(g * vec2(5.0, 40.0));
    c = mix(uBoard[1], uBoard[0], vein * 0.75);
    if (n.y < 0.7) c = mix(c, uBoard[0], 0.75);
    // Direkt an der Schale liegt der dunkelste Schatten.
    float near = length(max(abs(vRest.xz) - vec2(0.36, 0.2), 0.0));
    if (vRest.y < -0.0215) near = 0.0;
    float shade = max((1.0 - lit) * 0.62, 0.7 * fade(0.075, 0.0, near));
    c = mix(c, uBoard[0] * 0.62, shade * step(0.5, n.y));
  } else {
    float t = length(vRest.xz / vec2(0.47, 0.3));
    float patch_ = soft(vRest.xz * 24.0 + 4.0) * 0.65 + soft(vRest.xz * 61.0) * 0.35;
    float middle = length(vRest.xz * vec2(1.0, 1.25));
    float moss = smoothstep(0.075, 0.082, middle + (patch_ - 0.5) * 0.075);
    // Kleine Tupfen, etwas gedreht und verbogen, damit man kein Raster sieht
    vec2 g = mat2(0.8, 0.6, -0.6, 0.8) * vRest.xz;
    float dots = soft(g * vec2(120.0, 170.0) + soft(g * 45.0) * 3.0);
    float tone = d + (dots - 0.5) * 0.13 - (1.0 - lit) * 0.3 - smoothstep(0.45, 1.0, t) * 0.12;
    vec3 m = mix(uMoss[0] * 0.74, uMoss[0], smoothstep(0.62, 0.68, tone));
    m = mix(m, uMoss[1], smoothstep(0.84, 0.9, tone + (dots - 0.5) * 0.16));
    vec3 s = mix(uSoil, uSoil * 0.72, smoothstep(0.45, 0.6, dots + (1.0 - lit) * 0.3));
    c = mix(s, m, moss);
    c = mix(c, uMoss[0] * 0.6, smoothstep(0.92, 1.0, t) * 0.7);
    // Nur ein Hauch von Schnee: kleine Wehen, das Moos bleibt grün. Auf der Seite ohne Sonne sind sie grau.
    if (uSnow > 0.01) {
      float deep = drift(vRest.xz), least = snowline();
      float thin = fwidth(deep) + 0.006;
      c = mix(c, uMoss[0] * 0.62, smoothstep(least - 0.07, least, deep) * 0.7);
      // Am Rand ist die Wehe grau, weil sie dort abfällt, nach innen läuft sie weich ins Weiß.
      float bright = smoothstep(0.0, 0.16, deep - least) * smoothstep(0.1, 0.7, lit);
      bright *= mix(0.45, 1.0, smoothstep(0.62, 0.86, d));
      c = mix(c, mix(uFrost, uSnowTone, bright), smoothstep(least, least + thin, deep));
    }
  }
  color = vec4(printed(c, 0.06), 1.0);
}`

/** Der Tisch: unsichtbar, nur der Schatten von Brett und Baum ist zu sehen. */
const TABLE_VERTEX = /* glsl */ `${HEAD}
uniform mat4 uView;
uniform float uPot, uLow;
out vec3 vPos;
void main() {
  vPos = vec3(float(gl_VertexID & 1) * 4.0 - 2.0, uLow * uPot, float(gl_VertexID >> 1) * 4.0 - 2.0);
  gl_Position = uView * vec4(vPos, 1.0);
}`

const TABLE_FRAGMENT = /* glsl */ `${HEAD}
in vec3 vPos;
out vec4 color;
uniform vec3 uSun;
uniform float uPot;
uniform vec2 uBoardSize;
uniform vec3 uShade;
void main() {
  vec2 q = abs(vPos.xz - vec2(uSun.x, uSun.z) * -0.06 * uPot) - uBoardSize * uPot + 0.05 * uPot;
  float d = (length(max(q, 0.0)) + min(max(q.x, q.y), 0.0)) / uPot - 0.05;
  float a = 0.8 * exp(-max(d, 0.0) * 16.0) * fade(0.4, 0.0, d);
  color = vec4(uShade * a, a);
}`

/** Hügel im Dunst, weit hinter dem Baum. Beim Drehen ziehen sie langsam vorbei. */
const HILLS_VERTEX = /* glsl */ `${HEAD}
out vec2 vAt;
void main() {
  vAt = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(vAt * 2.0 - 1.0, 0.999, 1.0);
}`

const HILLS_FRAGMENT = /* glsl */ `${HEAD}
in vec2 vAt;
out vec4 color;
${NOISE}
uniform float uShape, uDrift, uTall;
uniform vec3 uHill[2];
float ridge(float x, float seed) {
  return 0.5 + 0.3 * sin(x * 2.3 + seed) + 0.17 * sin(x * 5.1 + seed * 2.7) + 0.06 * sin(x * 11.7 + seed * 1.3) + 0.022 * sin(x * 27.0 + seed * 4.1);
}
void main() {
  float x = (vAt.x - 0.5) * uShape;
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 2; i++) {
    float top = i == 0 ? 0.4 + 0.15 * ridge(x * 1.1 + uDrift * 0.6, 3.0) : 0.29 + 0.13 * ridge(x * 1.35 + uDrift, 5.3);
    float edge = smoothstep(-0.6, 0.6, (top - vAt.y) * uTall);
    float mist = pow(clamp(1.0 - (top - vAt.y) / (i == 0 ? 0.2 : 0.24), 0.0, 1.0), 1.6);
    float a = edge * mist * (i == 0 ? 0.72 : 0.8);
    sum = vec4(uHill[i] * a, a) + sum * (1.0 - a);
  }
  // Zu den Seiten hin löst sich alles im Dunst auf.
  float side = smoothstep(0.0, 0.2, vAt.x) * fade(1.0, 0.8, vAt.x);
  color = sum * side;
}`

const EDGES_FRAGMENT = /* glsl */ `${HEAD}
in vec2 vAt;
out vec4 color;
void main() {
  float side = smoothstep(0.0, 0.06, vAt.x) * fade(1.0, 0.94, vAt.x);
  color = vec4(side * smoothstep(0.0, 0.04, vAt.y) * fade(1.0, 0.965, vAt.y));
}`

const FLAKES_VERTEX = /* glsl */ `${HEAD}
uniform mat4 uView;
uniform float uTime, uPx, uTall;
out float vAlpha;
float roll(float a) { return fract(sin(a * 91.7) * 4373.3); }
void main() {
  float i = float(gl_VertexID);
  float fall = 0.045 + 0.03 * roll(i + 1.0);
  float way = fract(roll(i + 9.0) + uTime * fall);
  vec3 p = vec3((roll(i + 3.0) - 0.5) * 1.5, mix(1.06, 0.0, way), (roll(i + 5.0) - 0.4) * 0.9);
  p.x += 0.03 * sin(uTime * 0.6 + i * 2.0) + 0.05 * (way - 0.5);
  gl_Position = uView * vec4(p * uTall, 1.0);
  gl_PointSize = (2.6 + 2.8 * roll(i + 7.0)) * uPx;
  vAlpha = smoothstep(0.0, 0.12, way) * fade(1.0, 0.8, way);
}`

const FLAKES_FRAGMENT = /* glsl */ `${HEAD}
in float vAlpha;
out vec4 color;
uniform vec3 uSnowTone;
uniform float uSnow;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = fade(1.0, 0.45, d) * vAlpha * uSnow;
  color = vec4(uSnowTone * a, a);
}`

const CAST_FRAGMENT = `${HEAD}
void main() {}`
/** Dieselbe Form für das Schattenbild. Dort wird das Licht nicht gefragt, es entsteht ja gerade erst. */
const cast = (vertex: string) => vertex.replace(HEAD, `${HEAD}#define CAST\n`)

/** Halbe Breite eines Blatts an einigen Stellen vom Ansatz bis zur Spitze */
const OUTLINE: [number, number][] = [
  [0, 0.034], [0.11, 0.03], [0.145, 0.056], [0.19, 0.115], [0.25, 0.178], [0.32, 0.227], [0.4, 0.257], [0.49, 0.264], [0.58, 0.244],
  [0.67, 0.204], [0.76, 0.152], [0.85, 0.094], [0.93, 0.042], [1, 0],
]
/** Dasselbe für ein einzelnes Blütenblatt: rund, vorn mit einer kleinen Kerbe */
const PETAL: [number, number][] = [
  [0, 0.05], [0.1, 0.12], [0.22, 0.19], [0.36, 0.25], [0.5, 0.285], [0.64, 0.29], [0.76, 0.265], [0.87, 0.21], [0.95, 0.14], [1, 0.07],
]
type LeafShape = 'fine' | 'good' | 'plain' | 'petal'
function leafMesh(shape: LeafShape) {
  const points: number[] = []
  const index: number[] = []
  if (shape === 'good' || shape === 'plain') {
    const rows = shape === 'good' ? [[0.13, 0.11], [0.28, 0.235], [0.46, 0.27], [0.66, 0.2], [0.84, 0.09]] : [[0.3, 0.25], [0.66, 0.21]]
    points.push(0, 0)
    for (const [y, w] of rows) points.push(-w, y, w, y)
    points.push(0, 1)
    index.push(0, 2, 1)
    for (let i = 1; i < rows.length * 2 - 1; i += 2) index.push(i, i + 1, i + 3, i, i + 3, i + 2)
    index.push(rows.length * 2 - 1, rows.length * 2, rows.length * 2 + 1)
  } else {
    const outline = shape === 'petal' ? PETAL : OUTLINE
    outline.forEach(([y, w], i) => {
      points.push(-w, y, 0, shape === 'petal' && i === outline.length - 1 ? 0.95 : y, w, y)
      if (i === 0) return
      const a = (i - 1) * 3
      index.push(a, a + 1, a + 3, a + 1, a + 4, a + 3, a + 1, a + 2, a + 4, a + 2, a + 5, a + 4)
    })
  }
  return { points: new Float32Array(points), index: new Uint16Array(index) }
}

/** Eine Kugel aus wenigen Dreiecken für die Polster */
function ballMesh() {
  const points: number[] = []
  const index: number[] = []
  const rows = 4
  const sides = 7
  for (let i = 0; i <= rows; i++)
    for (let k = 0; k < sides; k++) {
      const a = (i / rows) * Math.PI
      const b = ((k + (i % 2) / 2) / sides) * 2 * Math.PI
      points.push(Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b))
      if (i === rows) continue
      const p = i * sides + k
      const q = i * sides + ((k + 1) % sides)
      index.push(p, q, p + sides, q, q + sides, p + sides)
    }
  return { points: new Float32Array(points), index: new Uint16Array(index) }
}

/** Fünf Blütenblätter und die Mitte. Je Punkt: Winkel, quer, längs, wie weit über der Blüte */
function bloomMesh(plain: boolean) {
  const points: number[] = []
  const index: number[] = []
  const rows = plain ? [0.12, 0.6, 1] : [0.1, 0.3, 0.55, 0.78, 0.93, 1]
  const across = plain ? [-1, 0, 1] : [-1, -0.5, 0, 0.5, 1]
  const wideOf = (r: number) => (plain && r === 1 ? 0.26 : 0.62 * Math.sqrt(r) * Math.sqrt(1.06 - r) + 0.02)
  for (let petal = 0; petal < 5; petal++) {
    const first = points.length / 4
    rows.forEach((r, i) => {
      const wide = wideOf(r)
      for (const x of across) {
        // Vorn hat jedes Blütenblatt eine kleine Kerbe.
        const notch = i === rows.length - 1 && x === 0 ? 0.92 : r - Math.abs(x) * 0.02
        points.push((petal / 5) * 2 * Math.PI, x * wide, notch, 0)
      }
      if (i === 0) return
      const n = across.length
      for (let k = 0; k < n - 1; k++) {
        const p = first + (i - 1) * n + k
        index.push(p, p + 1, p + n, p + 1, p + n + 1, p + n)
      }
    })
  }
  const middle = points.length / 4
  points.push(0, 0, 0.001, 0.14)
  for (let k = 0; k < 10; k++) points.push((k / 10) * 2 * Math.PI, 0, 0.24, 0.1)
  for (let k = 0; k < 10; k++) index.push(middle, middle + 1 + k, middle + 1 + ((k + 1) % 10))
  return { points: new Float32Array(points), index: new Uint16Array(index) }
}

const rgb = (text: string): Vec => {
  const m = /^#([0-9a-f]{6})$/i.exec(text.trim())
  const n = m ? parseInt(m[1], 16) : 0x888888
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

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
  const pot = build(gl, VESSEL_VERTEX, VESSEL_FRAGMENT)
  const table = build(gl, TABLE_VERTEX, TABLE_FRAGMENT)
  const hills = build(gl, HILLS_VERTEX, HILLS_FRAGMENT)
  const flakes = build(gl, FLAKES_VERTEX, FLAKES_FRAGMENT)
  const edges = build(gl, HILLS_VERTEX, EDGES_FRAGMENT)
  const castWood = build(gl, cast(WOOD_VERTEX), CAST_FRAGMENT)
  const castLeaf = build(gl, cast(LEAF_VERTEX), CAST_FRAGMENT)
  const castPad = build(gl, cast(PAD_VERTEX), CAST_FRAGMENT)
  const castPot = build(gl, cast(VESSEL_VERTEX), CAST_FRAGMENT)
  const programs = [wood, leaf, pad, flower, pot, table, hills, flakes, edges, castWood, castLeaf, castPad, castPot]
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

  // Schale, Brett und Moos
  const vesselForm = vessel()
  const vesselArray = newArray()
  const vesselPoints = newBuffer()
  fill(gl.ARRAY_BUFFER, vesselPoints, vesselForm.points)
  attribute(0, vesselPoints, 3, gl.FLOAT, 28, 0)
  attribute(1, vesselPoints, 3, gl.FLOAT, 28, 12)
  attribute(2, vesselPoints, 1, gl.FLOAT, 28, 24)
  fill(gl.ELEMENT_ARRAY_BUFFER, newBuffer(), vesselForm.index)

  // Holz
  const woodData = { from: newBuffer(), spot: newBuffer(), normal: newBuffer(), skin: newBuffer(), index: newBuffer() }
  const woodArray = newArray()
  attribute(0, woodData.from, 3, gl.FLOAT)
  attribute(1, woodData.spot, 3, gl.FLOAT)
  attribute(2, woodData.normal, 4, gl.BYTE)
  attribute(3, woodData.skin, 4, gl.FLOAT)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, woodData.index)

  // Blätter: eine feine Form für junge Pflanzen und zwei einfachere für den älteren Baum
  const leafData = { from: newBuffer(), spot: newBuffer(), turn: newBuffer(), look: newBuffer() }
  const looseData = { spot: newBuffer(), turn: newBuffer(), look: newBuffer() }
  const leafArray = (shape: LeafShape, data: { from?: WebGLBuffer; spot: WebGLBuffer; turn: WebGLBuffer; look: WebGLBuffer }) => {
    const mesh = leafMesh(shape)
    const array = newArray()
    const points = newBuffer()
    fill(gl.ARRAY_BUFFER, points, mesh.points)
    attribute(0, points, 2, gl.FLOAT)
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
  const looseLeaf = leafArray('fine', looseData)
  const loosePetal = leafArray('petal', looseData)

  const ball = ballMesh()
  const padData = { from: newBuffer(), spot: newBuffer() }
  const padArray = newArray()
  const ballPoints = newBuffer()
  fill(gl.ARRAY_BUFFER, ballPoints, ball.points)
  attribute(0, ballPoints, 3, gl.FLOAT)
  attribute(1, padData.from, 4, gl.FLOAT, 0, 0, true)
  attribute(2, padData.spot, 4, gl.FLOAT, 0, 0, true)
  fill(gl.ELEMENT_ARRAY_BUFFER, newBuffer(), ball.index)

  const bloomData = { from: newBuffer(), spot: newBuffer(), turn: newBuffer() }
  const [fineBloom, plainBloom] = [false, true].map((plain) => {
    const mesh = bloomMesh(plain)
    const array = newArray()
    const points = newBuffer()
    fill(gl.ARRAY_BUFFER, points, mesh.points)
    attribute(0, points, 4, gl.FLOAT)
    attribute(1, bloomData.from, 4, gl.FLOAT, 0, 0, true)
    attribute(2, bloomData.spot, 4, gl.FLOAT, 0, 0, true)
    attribute(3, bloomData.turn, 4, gl.BYTE, 0, 0, true)
    fill(gl.ELEMENT_ARRAY_BUFFER, newBuffer(), mesh.index)
    return { array, count: mesh.index.length }
  })
  const nothing = newArray()
  gl.bindVertexArray(null)

  // Der Schatten: ein Bild aus der Sicht der Sonne, in dem nur die Entfernung steht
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

  // Farben aus dem Design
  const read = () => {
  const style = getComputedStyle(canvas)
  const tone = (name: string) => rgb(style.getPropertyValue(name))
  const tones = (name: string, count: number) => Array.from({ length: count }, (_, i) => tone(`--wn-tree-${name}-${i + 1}`))
  return {
    paper: tone('--wn-cream'),
    ink: tone('--wn-tree-line'),
    snow: tone('--wn-tree-snow'),
    frost: tone('--wn-tree-frost'),
    bark: tones('bark', 3),
    stem: tone('--wn-tree-stem'),
    leaf: tones('leaf', 5),
    young: tones('young', 5),
    copper: tones('copper', 3),
    bloom: tone('--wn-tree-bloom'),
    bloomDeep: tone('--wn-tree-bloom-deep'),
    bloomCore: tone('--wn-tree-bloom-core'),
    pot: tones('pot', 3),
    board: tones('board', 2),
    moss: tones('moss', 2),
    soil: tone('--wn-tree-soil'),
    shade: tone('--wn-tree-shade'),
    hills: [tone('--wn-hill-far'), tone('--wn-hill-sage')],
  }
  }
  let colors = read()

  let now: { tree: Tree; n: number; from: number } | null = null
  let season: Season = { snow: 0, fresh: 0, copper: 0 }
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
      gl.bindVertexArray(woodArray)
      fill(gl.ELEMENT_ARRAY_BUFFER, woodData.index, form.woodIndex)
      gl.bindVertexArray(null)
      fill(gl.ARRAY_BUFFER, leafData.from, before?.leafSpot ?? form.leafSpot)
      fill(gl.ARRAY_BUFFER, leafData.spot, form.leafSpot)
      fill(gl.ARRAY_BUFFER, leafData.turn, form.leafTurn)
      fill(gl.ARRAY_BUFFER, leafData.look, form.leafLook)
      fill(gl.ARRAY_BUFFER, padData.from, before?.padSpot ?? form.padSpot)
      fill(gl.ARRAY_BUFFER, padData.spot, form.padSpot)
      fill(gl.ARRAY_BUFFER, bloomData.from, before?.bloomSpot ?? form.bloomSpot)
      fill(gl.ARRAY_BUFFER, bloomData.spot, form.bloomSpot)
      fill(gl.ARRAY_BUFFER, bloomData.turn, form.bloomTurn)
      now = { tree, n: tree.shoots, from: tree.shootsBefore }
    },
    season(next) {
      season = next
    },
    recolor() {
      colors = read()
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
      // Von der Seite kommt das Brett auf einen zu. Dann geht die Kamera etwas zurück, damit unten nichts fehlt.
      const along = Math.sin(a) ** 2
      const low = -BOARD.high * potSize
      // Junge Pflanzen sind niedrig. Sie rücken höher ins Bild, damit nicht alles am unteren Rand steht.
      const middleAt = 0.402 - 0.026 * along
      const top = now.tree.topBefore + (now.tree.top - now.tree.topBefore) * view.grown
      const tall =
        Math.max(viewOf(n), (top - low) / (middleAt + 0.45), (BOARD.wide * 2 * potSize + 0.06) / shape, (viewOf(n) * (1.24 + 0.09 * clamp01((n - 150) / 500))) / shape) * (1 + 0.06 * along)
      const close = view.focus ? view.lean : 0
      const rest: Vec = [0, low + tall * middleAt, 0]
      // Eine junge Pflanze ist ohnehin groß im Bild. An den alten Baum rückt die Kamera etwas heran, er bleibt aber ganz zu sehen.
      const near = clamp01((n - 20) / 90)
      const lean = close * (0.1 + 0.2 * near)
      const way = view.focus ? sub(view.focus, rest) : rest
      const target = view.focus ? add(rest, [way[0] * lean, way[1] * lean * 0.25, way[2] * lean]) : rest
      const zoom = 1 - close * 0.1 * near
      const distance = (tall * zoom) / 2 / Math.tan((FOV * Math.PI) / 360)
      const back: Vec = [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)]
      const eye = add(target, mul(back, distance))
      const camera = matMul(perspective(FOV, shape, NEAR, FAR), lookAt(eye, target))
      // Das Licht kommt immer von links vorn oben, egal wie der Baum gedreht ist.
      const right: Vec = [Math.cos(a), 0, -Math.sin(a)]
      const front: Vec = [Math.sin(a), 0, Math.cos(a)]
      const sun = unit(add(add(mul(right, -0.52), mul(front, 0.5)), [0, 1, 0]))
      const middle: Vec = [0, tall * 0.4, 0]
      const lamp = matMul(ortho(tall * 0.78, 0.5, 6.5), lookAt(add(middle, mul(sun, 3.5)), middle))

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
        gl.uniform1f(p.at('uPx'), ratio)
        gl.uniform3fv(p.at('uPaper'), colors.paper)
        gl.uniform3fv(p.at('uInk'), colors.ink)
        gl.uniform3fv(p.at('uSnowTone'), colors.snow)
        gl.uniform3fv(p.at('uFrost'), colors.frost)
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
      const drawVessel = () => {
        gl.bindVertexArray(vesselArray)
        gl.drawElements(gl.TRIANGLES, vesselForm.index.length, gl.UNSIGNED_SHORT, 0)
        drawn += vesselForm.index.length / 3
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
        drawMany(padArray, ball.index.length, pads)
      }
      share(castPot, lamp)
      drawVessel()

      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.bindTexture(gl.TEXTURE_2D, shadowMap)
      gl.viewport(0, 0, w, h)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)

      // Hügel und Schatten liegen hinter allem.
      gl.depthMask(false)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      gl.bindVertexArray(nothing)
      gl.useProgram(hills.program)
      gl.uniform1f(hills.at('uShape'), shape)
      gl.uniform1f(hills.at('uTall'), h)
      gl.uniform1f(hills.at('uDrift'), -a * 1.1)
      gl.uniform3fv(hills.at('uHill'), colors.hills.flat())
      share(table, camera)
      gl.uniform1f(table.at('uLow'), -BOARD.high)
      gl.uniform2f(table.at('uBoardSize'), BOARD.wide, BOARD.deep)
      gl.uniform3fv(table.at('uShade'), colors.shade)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      gl.disable(gl.BLEND)
      gl.depthMask(true)

      const line = ratio
      gl.enable(gl.CULL_FACE)
      for (const outline of [true, false]) {
        gl.cullFace(outline ? gl.FRONT : gl.BACK)
        share(pot, camera)
        gl.uniform1f(pot.at('uLine'), outline ? line * 0.85 : 0)
        gl.uniform3fv(pot.at('uPotTone'), colors.pot.flat())
        gl.uniform3fv(pot.at('uBoard'), colors.board.flat())
        gl.uniform3fv(pot.at('uMoss'), colors.moss.flat())
        gl.uniform3fv(pot.at('uSoil'), colors.soil)
        drawVessel()
        share(wood, camera)
        gl.uniform1f(wood.at('uLine'), outline ? line * 0.9 : 0)
        gl.uniform3fv(wood.at('uBark'), colors.bark.flat())
        gl.uniform3fv(wood.at('uStem'), colors.stem)
        gl.uniform1f(wood.at('uYouth'), clamp01(1.15 - n / 22))
        drawWood()
      }
      gl.disable(gl.CULL_FACE)

      if (pads > 0) {
        share(pad, camera)
        gl.uniform3fv(pad.at('uLeaf'), colors.leaf.flat())
        drawMany(padArray, ball.index.length, pads)
      }
      const leafColors = colors.leaf.map((c, i) => c.map((v, k) => v + (colors.young[i][k] - v) * season.fresh * 0.75))
      const useLeaf = () => {
        share(leaf, camera)
        gl.uniform3fv(leaf.at('uLeaf'), leafColors.flat())
        gl.uniform3fv(leaf.at('uYoung'), colors.young.flat())
        gl.uniform3fv(leaf.at('uCopper'), colors.copper.flat())
        gl.uniform3fv(leaf.at('uStem'), colors.stem)
        gl.uniform1f(leaf.at('uCopperShare'), season.copper)
        gl.uniform1f(leaf.at('uVeins'), clamp01(1.2 - n / 26))
        gl.uniform4f(leaf.at('uTint'), 0, 0, 0, 0)
        gl.uniform1f(leaf.at('uPetal'), 0)
      }
      useLeaf()
      gl.uniform1f(leaf.at('uLine'), line * 0.95)
      gl.uniform1f(leaf.at('uBack'), 0.011 + 0.029 * dense)
      drawMany(leafForm.array, leafForm.count, leaves)
      gl.uniform1f(leaf.at('uLine'), 0)
      drawMany(leafForm.array, leafForm.count, leaves)

      if (blooms > 0) {
        share(flower, camera)
        gl.uniform3fv(flower.at('uBloom'), colors.bloom)
        gl.uniform3fv(flower.at('uBloomDeep'), colors.bloomDeep)
        gl.uniform3fv(flower.at('uBloomCore'), colors.bloomCore)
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
          fill(gl.ARRAY_BUFFER, looseData.look, new Uint8Array(some.flatMap(() => [0, 120, kind === 'petal' ? 235 : 140, 255])), gl.DYNAMIC_DRAW)
          useLeaf()
          gl.uniform1f(leaf.at('uWind'), 0)
          gl.uniform4f(leaf.at('uWeight'), 0, 0, 0, 0)
          gl.uniform1f(leaf.at('uSnow'), 0)
          gl.uniform1f(leaf.at('uCloud'), 0)
          const form = kind === 'petal' ? loosePetal : looseLeaf
          if (kind === 'petal') {
            gl.uniform1f(leaf.at('uPetal'), 1)
            gl.uniform4f(leaf.at('uTint'), ...colors.bloom, 1)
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
      // Ragt beim Heranfahren etwas über das Feld hinaus, läuft es am Rand weich aus.
      gl.enable(gl.BLEND)
      gl.depthMask(false)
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
      gl.deleteTexture(shadowMap)
      gl.deleteFramebuffer(shadow)
      // Den Speicher der Grafikeinheit erst freigeben, wenn das Feld wirklich weg ist.
      window.setTimeout(() => {
        if (!canvas.isConnected) gl.getExtension('WEBGL_lose_context')?.loseContext()
      })
    },
  }
}
