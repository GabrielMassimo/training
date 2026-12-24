// Zeichenprogramme und Netze für das Laub: die Blätter und die Polster darunter. Wo jedes sitzt, rechnet
// src/tree/leaves.ts aus.
//
// Junge Pflanze: große Blätter mit Stiel, Rippe und geschwungenen Adern, jede Hälfte in ihrem eigenen Licht.
// Alter Baum: Jedes Blatt ist eine einzige flache Farbe. Sie richtet sich nach seinem Platz in der Wolke und kaum
// nach dem Blatt selbst, so entstehen große ruhige Flächen, und man erkennt Blätter nur noch dort, wo zwei Töne
// aneinanderstoßen, und am Umriss.

import { HEAD, LIGHT, NOISE, PRINT, RIM, WORLD } from './glsl.ts'

/** Wie hell eine Stelle der Krone ist: oben und zum Licht hin hell, unten und im Schatten dunkel, hinter dem Baum gedämpft */
const CROWN = /* glsl */ `
float crown(vec3 lit, float high, float free, vec3 spot) {
  float back = fade(0.02, -0.5, dot(normalize(vec3(uEye.x, 0.0, uEye.z)), spot));
  float under = 0.24 * fade(0.42, 0.05, high);
  return 0.01 + 0.6 * smoothstep(-0.2, 0.95, dot(lit, uSun)) + 0.8 * (high - 0.47) - under - (1.0 - free) * 0.2 - 0.12 * back;
}
`

/** Im Herbst färbt sich das Laub von oben und außen her, büschelweise und nicht Blatt für Blatt. */
const TURNED = /* glsl */ `
uniform float uCopperShare;
float turned(vec3 spot, float high, float chance) {
  if (uCopperShare <= 0.0) return 0.0;
  return clamp((uCopperShare * 2.0 - chance * 0.2 - (1.0 - high) * 0.7 - soft3(spot * 6.0 + 40.0) * 1.1) * 1.3, 0.0, 1.0);
}
`
const AUTUMN = /* glsl */ `
uniform vec3 uCopper[3];
vec3 autumn(vec3 c, float tone, float much) {
  return mix(c, mix(mix(uCopper[0], uCopper[1], smoothstep(0.15, 0.45, tone)), uCopper[2], smoothstep(0.55, 0.9, tone)), much);
}
`

export const LEAF_VERTEX = /* glsl */ `${HEAD}
/** Quer, längs und wie weit außen, −1 und 1 = am Rand */
layout(location = 0) in vec3 aShape;
layout(location = 1) in vec4 iFrom;
layout(location = 2) in vec4 iSpot;
layout(location = 3) in vec4 iAxis;
layout(location = 4) in vec4 iFace;
layout(location = 5) in vec4 iLit;
layout(location = 6) in vec4 iLook;
${WORLD}
${LIGHT}
${NOISE}
${CROWN}
${TURNED}
${RIM}
uniform float uLeaves, uCloud;
/** 1 = Blätter so groß, dass man an jedem Mitte und Hälften sieht, 0 = nur noch Flächen */
uniform float uAlone;
/** Wie weit der neueste Trieb gewachsen ist, −1 bis 0 */
uniform float uAge;
uniform float uSnow;
/** Blütenblätter in der Luft sind gewölbt statt in der Mitte gefaltet. */
uniform float uPetal;
out vec3 vShape;
out float vTone;
out float vSide;
flat out vec4 vLook;
flat out float vCold;
flat out float vShine;
flat out float vYoung;
flat out float vTurned;
out float vUp;
/** Wie sehr die Kante hier im Licht von hinten leuchtet */
out float vEdge;
#ifdef DEW
/** Wie viel Tau es gibt, welcher Anteil der Blätter einen Tropfen trägt, Bildpunkte je Einheit */
uniform vec3 uDew;
uniform float uPx;
out float vDrop, vGlint;
flat out float vPx;
#endif
void main() {
#ifdef DEW
  // Nur manche Blätter tragen einen Tropfen, für die übrigen gibt es nichts zu rechnen.
  float r = fract(iLook.w * 61.7 + iFace.w * 3.3 + float(gl_VertexID) * 0.37 + 1.0), carries = clamp((uDew.y - fract(r * 13.3)) * 5.0, 0.0, 1.0);
  bool hangs = gl_VertexID == 0;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (carries == 0.0) return;
#endif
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
  // Unter dem Schnee sind die oberen Blätter niedergedrückt, sonst stächen überall Spitzen heraus.
  if (uSnow > 0.0) size *= 1.0 - 0.6 * uSnow * uDense * smoothstep(0.5, 0.75, iLook.y);
  vec3 axis = normalize(iAxis.xyz), face = normalize(iFace.xyz);
  // In der Wolke dreht sich jedes Blatt ein wenig zum Betrachter, sonst sähe man viele nur als Strich.
  face += normalize(uEye - spot.xyz) * 0.7 * uCloud;
  face = normalize(face - axis * dot(axis, face));
  vec3 right = cross(axis, face);
  float move = sin(uTime * 1.9 + iFace.w * 9.0 + spot.x * 5.0) * 0.6 + sin(uTime * 3.1 + iFace.w * 23.0) * 0.4;
  face = normalize(face + right * move * 0.07 * uWind + axis * 0.03 * uWind * move);
  axis = normalize(axis + face * move * 0.035 * uWind);
  right = cross(axis, face);
  float x = aShape.x * iLook.z * 1.8, y = aShape.y;
  float fold = mix(1.6, 0.34, flatness), bend = iAxis.w;
  // Jedes Blatt ist leicht gebogen, die Spitze neigt sich dabei nach unten.
  float sickle = (iFace.w * 0.07 - right.y * 0.2) * (1.0 - uPetal) * mix(1.0, 0.5, uCloud);
  // Im Büschel stecken die Stiele in der Mitte, sonst klaffte dort ein Loch.
  vec3 base = alive(spot.xyz) - axis * size * 0.13 * uCloud;
  float curl = mix(abs(x) * fold, x * x * 1.7, uPetal);
  vec3 spine = base + (axis * y + right * sickle * y * y - face * bend * y * y) * size;
  vec3 p = spine + (right * x * mix(0.35, 1.0, flatness) + face * curl) * size;
  vec3 away = uLine > 0.0 ? normalize(right * aShape.z + axis * (y - 0.45) * mix(0.6, 1.6, step(0.99, y))) : axis;
  gl_Position = size < 0.0002 ? vec4(2.0, 2.0, 2.0, 1.0) : place(p, away, mix(1.0, 0.62, uCloud) * mix(0.55, 1.0, smoothstep(0.1, 0.2, y)) * smoothstep(0.0, 0.03, size));

  // Licht und Schatten gelten für das ganze Blatt: Jedes ist eine flache Farbfläche.
  vec3 lit = normalize(iLit.xyz);
  vEdge = lightEdge(normalize(away + lit * 0.9 * uCloud));
  float own = dot(face, uSun);
  float free = sunlight(base + axis * size * 0.4 + uSun * (0.05 + size * 0.3), 0.012);
  float cloudy = crown(lit, iLook.y, free, spot.xyz) + iFace.w * mix(0.05, 0.09, uAlone) + own * mix(0.06, 0.16, uAlone);
  float single = 0.44 + 0.3 * own - (1.0 - free) * 0.16 + iFace.w * 0.05;
  // Große Blätter werden nie ganz hell, sonst gingen ihre Adern unter.
  vTone = min(mix(single, cloudy, uCloud), 1.0 - 0.28 * uAlone);
  if (dot(face, uEye - p) < 0.0) vTone -= 0.1 * uAlone;
  vSide = dot(right, uSun) * mix(0.05, 0.3, uAlone);
  vShape = aShape;
  vUp = (p.y - base.y - axis.y * size * 0.5) / max(size, 0.0001);
  vLook = iLook;
  vYoung = exp(-0.85 * max(uAge + iLook.x * 255.0, 0.0));
  vTurned = turned(spot.xyz, iLook.y, iLook.w);
  vCold = smoothstep(0.35, 0.75, lit.y) * smoothstep(0.35, 0.8, iLook.y);
#ifdef DEW
  // Was an der Spitze hängt, wird langsam größer, löst sich irgendwann und fällt. Nach oben zeigende Spitzen tragen nichts.
  // Was auf dem Blatt liegt, sieht man nur auf der Oberseite, solange die Blätter groß sind.
  float lasts = (22.0 + 20.0 * fract(r * 7.7)) * (1.0 + 4.0 * uDense);
  float t = fract(uTime / lasts + r * 5.0), gone = hangs && uWind > 0.0 ? max(t - 1.0 + 1.4 / lasts, 0.0) * lasts : 0.0;
  float held = carries * step(0.01, size) * (hangs ? smoothstep(0.0, 0.4, uWind > 0.0 ? t : 0.4 + t) * fade(0.45, 0.1, axis.y) : smoothstep(0.12, 0.4, dot(face, normalize(uEye - p))) * fade(0.42, 0.15, uDense));
  vDrop = uDew.x * smoothstep(0.0, 0.3, held) * fade(0.62, 0.4, gone);
  vGlint = 1.5 * pow(0.5 + 0.5 * sin(uTime * (0.5 + 0.4 * r) + r * 60.0), 14.0) * step(gone, 0.0);
  vPx = max(size * 0.075 * uDew.z * aShape.z, 1.7 * uPx) * mix(0.5, 1.0, held) * 3.0;
  gl_PointSize = vPx;
  vec4 hang = uView * vec4(p - vec3(0.0, hangs ? size * 0.02 + gone * gone * 0.9 : 0.0, 0.0), 1.0);
  gl_Position = vDrop < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : hang - vec4(0.0, 0.0, 0.0012 * hang.w, 0.0);
#endif
}`

export const LEAF_FRAGMENT = /* glsl */ `${HEAD}
in vec3 vShape;
in float vTone;
in float vSide;
flat in vec4 vLook;
flat in float vCold;
flat in float vShine;
flat in float vYoung;
flat in float vTurned;
in float vUp;
in float vEdge;
out vec4 color;
${NOISE}
${PRINT}
${AUTUMN}
uniform vec3 uLeaf[5];
uniform vec3 uYoung[5];
uniform vec3 uStem, uRimTone;
uniform float uLine, uCloud, uDense, uVeins;
/** Schwebt das Blatt allein, bekommt es seine Farbe von hier. */
uniform vec4 uTint;
vec3 tinted(float tone) {
  vec3 c = mix(ramp(uLeaf, tone), ramp(uYoung, tone + 0.04 + 0.12 * uCloud), vYoung);
  return autumn(c, tone, vTurned);
}
void main() {
  float y = vShape.y, edge = abs(vShape.z);
  float tone = vTone + sign(vShape.z) * vSide + (y - 0.5) * mix(0.16, 0.06, uCloud);
  if (uLine > 0.0) {
    // Je dichter das Laub, desto mehr geht die Linie im Ton der Blätter auf.
    vec3 line = mix(uInk, tinted(min(vTone, 0.6)) * 0.5, 0.45 + 0.35 * uCloud);
    color = vec4(mix(mix(line, uRimTone, vEdge * smoothstep(0.17, 0.22, y)), uTint.rgb * 0.7, uTint.a), 1.0);
    return;
  }
  vec3 c = vec3(0.0);
  // Mittelrippe und Adern, nur an großen Blättern: Sie biegen zum Rand hin nach vorn, dazwischen wölbt sich das Blatt.
  if (uVeins > 0.0) {
    float q = (y - 0.16 * edge - 0.12 * edge * edge) * 7.5;
    float v = fract(q) - 0.5;
    float body = smoothstep(0.17, 0.24, y) * (1.0 - uTint.a);
    c = tinted(tone - v * 0.12 * body * uVeins * (1.0 - edge * 0.5));
    float w = fwidth(vShape.x), vw = fwidth(q);
    float rib = fade(0.008 + w, 0.006, abs(vShape.x)) * fade(0.97, 0.75, y);
    float vein = fade(0.045 + vw, 0.03, abs(v)) * smoothstep(0.02, 0.08, edge) * fade(0.95, 0.55, edge) * fade(0.92, 0.78, y) * 0.5;
    vec3 pale = tinted(tone + 0.3);
    c = mix(c, pale, max(rib * 0.9, vein) * uVeins * body);
    c = mix(c, tinted(tone + 0.2), smoothstep(0.84, 0.92, edge) * 0.5 * uVeins * body);
  } else c = tinted(tone);
  c = mix(c, uYoung[4], vShine * (0.25 + 0.4 * uDense) * smoothstep(0.1, 0.5, tone));
  c = mix(c, uTint.rgb * (0.9 + 0.2 * y), uTint.a);
  // Der Stiel hat die Farbe des Zweigs.
  c = mix(uStem * 0.8, c, max(smoothstep(0.14, 0.18, y), step(uVeins, 0.0)));
  // Auf einzelnen großen Blättern liegt an der oberen Kante ein schmaler Streifen Schnee. In der Wolke liegt er als
  // Kissen auf den Blättern (PAD_FRAGMENT), dort sind sie nur bereift.
  if (uSnow > 0.0) {
    float rough = soft(vShape.xy * vec2(17.0, 9.0) + vLook.w * 40.0) - 0.5;
    float deep = vUp * 1.15 + edge * 0.3 + rough * 0.16 + 0.1 * uSnow - 0.46 + 0.2 * uCloud - smoothstep(0.15, 0.6, uDense) * 0.8;
    float width = fwidth(deep) + 0.004;
    c = mix(c, mix(uFrost, uSnowTone, smoothstep(0.05, 0.08, deep)), smoothstep(-width, width, deep) * smoothstep(0.17, 0.2, y) * (1.0 - vShine));
    c = mix(c, uFrost, 0.5 * uSnow * vCold * uCloud);
  }
  color = vec4(printed(c, 0.1), 1.0);
}`

/** Die Polster unter den Blättern: der ruhige Grundton der Wolke, damit man nicht durch sie hindurchsieht */
export const PAD_VERTEX = /* glsl */ `${HEAD}
layout(location = 0) in vec3 aShape;
layout(location = 1) in vec4 iFrom;
layout(location = 2) in vec4 iSpot;
layout(location = 3) in vec4 iTurn;
${WORLD}
${LIGHT}
${NOISE}
${CROWN}
${TURNED}
${RIM}
uniform float uLeaves;
/** Größer als 0: Statt des Polsters liegt hier ein Kissen aus Schnee, so viel breiter als das Polster. */
uniform float uCap, uCapLift, uSnow;
/** 1 = einzelne junge Büschel: Jedes trägt eine runde Haube. 0 = Die Kissen liegen flacher und laufen ineinander. */
uniform float uHood;
out float vTone;
out float vEdge;
out vec3 vSpot;
flat out float vTurned;
void main() {
  vec4 spot = mix(iFrom, iSpot, uGrown);
  // Das Polster des neuen Triebs kommt erst, wenn Blätter davor sind.
  if (iFrom.w < 0.0001 && iSpot.w > 0.0) spot.w = iSpot.w * smoothstep(0.45, 1.0, uLeaves);
  vSpot = spot.xyz + aShape * spot.w;
  vTurned = turned(spot.xyz, iTurn.w * 0.6 + 0.3, 0.5);
  if (uCap > 0.0) {
    // Außen auf der Wolke liegt weniger, dort schauen die Blätter heraus.
    float size = spot.w * uCap * smoothstep(-0.05, 0.5, iTurn.w + soft3(spot.xyz * 23.0) * 0.3 - 0.15) * mix(0.75, 1.0, uSnow);
    // Der Rand ist gebuchtet und hängt zwischen den Blättern etwas durch.
    float bay = soft3(spot.xyz * 31.0 + aShape * vec3(2.6, 0.0, 2.6)) - 0.5;
    float out_ = length(aShape.xz);
    vec3 q = alive(spot.xyz) + vec3(0.0, uCapLift, 0.0) + vec3(aShape.x, 0.0, aShape.z) * (1.0 + bay * mix(0.9, 0.6, uHood) * out_) * size;
    q.y += (aShape.y * mix(0.36, 0.52, uHood) - out_ * out_ * (0.1 + 0.16 * uHood + bay * 0.3)) * size - dot(aShape.xz, iTurn.xz) * size * 0.45;
    vec3 up = normalize(vec3(aShape.x * out_ * 1.6, 1.0, aShape.z * out_ * 1.6) + iTurn.xyz * vec3(0.9, 0.0, 0.9));
    vSpot = q;
    vEdge = lightEdge(normalize(vec3(aShape.x, aShape.y * 0.6, aShape.z)));
    vTone = 0.12 + 0.62 * dot(up, uSun) + 0.22 * aShape.y - (1.0 - sunlight(q + uSun * 0.05, 0.012)) * 0.3;
    gl_Position = size < 0.0002 ? vec4(2.0, 2.0, 2.0, 1.0) : place(q, normalize(vec3(aShape.x, aShape.y - 0.4, aShape.z)), 0.6 * smoothstep(0.0, 0.03, size));
    return;
  }
  vEdge = 0.0;
  // Unten ist es fast eben.
  vec3 p = alive(spot.xyz) + aShape * vec3(1.0, aShape.y > 0.0 ? 0.55 : 0.3, 1.0) * spot.w;
  vec3 lit = normalize(normalize(aShape * vec3(1.0, 1.8, 1.0)) * 0.5 + iTurn.xyz);
  float free = sunlight(p + uSun * 0.05, 0.012);
  vTone = crown(lit, iTurn.w * 0.5 + aShape.y * 0.25 + 0.25, free, spot.xyz);
  gl_Position = spot.w < 0.0002 ? vec4(2.0, 2.0, 2.0, 1.0) : place(p, normalize(aShape), 0.6);
}`

export const PAD_FRAGMENT = /* glsl */ `${HEAD}
in float vTone;
in float vEdge;
in vec3 vSpot;
flat in float vTurned;
out vec4 color;
${NOISE}
${PRINT}
${AUTUMN}
uniform vec3 uLeaf[5];
uniform vec3 uRimTone;
uniform float uLine, uCap;
void main() {
  if (uCap > 0.0) {
    if (uLine > 0.0) { color = vec4(mix(mix(uInk, uFrost, 0.6), uRimTone, vEdge), 1.0); return; }
    float tone = vTone + (soft3(vSpot * 60.0) - 0.5) * 0.1;
    vec3 c = mix(uFrost * 0.9, uFrost, smoothstep(0.3, 0.33, tone));
    color = vec4(mix(c, uSnowTone, smoothstep(0.5, 0.54, tone)), 1.0);
    return;
  }
  if (uLine > 0.0) { color = vec4(mix(uInk, uLeaf[0], 0.45), 1.0); return; }
  // Tupfen statt glatter Flächen, damit auch die Tiefe nach Laub aussieht
  float dabs = soft3(vSpot * vec3(62.0, 74.0, 62.0));
  float tone = vTone - 0.2 + smoothstep(0.5, 0.58, dabs) * 0.14;
  color = vec4(printed(autumn(ramp(uLeaf, tone), tone, vTurned), 0.08), 1.0);
}`

/** Halbe Breite eines Blatts, 0 = Ansatz des Stiels, 1 = Spitze: rund am Grund, vorn lang ausgezogen */
const STALK = 0.15
function leafWide(y: number) {
  if (y <= STALK) return 0.017
  const t = (y - STALK) / (1 - STALK)
  return Math.max(0.264 * 3.62 * t ** 0.72 * (1 - t) ** 1.2, 0.017 * (1 - t))
}
/** Dasselbe für ein einzelnes Blütenblatt: rund, vorn mit einer kleinen Kerbe */
const PETAL: [number, number][] = [
  [0, 0.05], [0.1, 0.12], [0.22, 0.19], [0.36, 0.25], [0.5, 0.285], [0.64, 0.29], [0.76, 0.265], [0.87, 0.21], [0.95, 0.14], [1, 0.07],
]
export type LeafShape = 'fine' | 'good' | 'plain' | 'petal'
export function leafMesh(shape: LeafShape) {
  const points: number[] = []
  const index: number[] = []
  if (shape === 'good' || shape === 'plain') {
    const rows = shape === 'good' ? [0.17, 0.25, 0.42, 0.64, 0.84].map((y) => [y, leafWide(y)]) : [[0.3, 0.25], [0.66, 0.2]]
    points.push(0, 0, 0)
    for (const [y, w] of rows) points.push(-w, y, -1, w, y, 1)
    points.push(0, 1, 0)
    index.push(0, 2, 1)
    for (let i = 1; i < rows.length * 2 - 1; i += 2) index.push(i, i + 1, i + 3, i, i + 3, i + 2)
    index.push(rows.length * 2 - 1, rows.length * 2, rows.length * 2 + 1)
  } else {
    const rows =
      shape === 'petal' ? PETAL : [0, 0.08, 0.14, 0.158, 0.175, 0.2, 0.235, 0.28, 0.34, 0.41, 0.49, 0.57, 0.65, 0.73, 0.8, 0.87, 0.93, 1].map((y): [number, number] => [y, leafWide(y)])
    rows.forEach(([y, w], i) => {
      points.push(-w, y, -1, 0, shape === 'petal' && i === rows.length - 1 ? 0.95 : y, 0, w, y, 1)
      if (i === 0) return
      const a = (i - 1) * 3
      index.push(a, a + 1, a + 3, a + 1, a + 4, a + 3, a + 1, a + 2, a + 4, a + 2, a + 5, a + 4)
    })
  }
  return { points: new Float32Array(points), index: new Uint16Array(index) }
}

/** Ein Kissen aus Schnee: oben flach, am Rand rund. Je Punkt der Platz von oben gesehen und die Höhe */
export function capMesh() {
  const rings: [number, number][] = [[0.5, 0.93], [0.83, 0.64], [1, 0.14], [0.93, -0.15]]
  const sides = 12
  const points = [0, 1, 0]
  const index: number[] = []
  rings.forEach(([r, y], i) => {
    for (let k = 0; k < sides; k++) {
      const a = ((k + (i % 2) / 2) / sides) * 2 * Math.PI
      points.push(Math.cos(a) * r, y, Math.sin(a) * r)
      const p = 1 + i * sides + k
      const q = 1 + i * sides + ((k + 1) % sides)
      if (i === 0) index.push(0, p, q)
      else index.push(p - sides, p, q - sides, q - sides, p, q)
    }
  })
  return { points: new Float32Array(points), index: new Uint16Array(index) }
}

/** Eine Kugel aus wenigen Dreiecken für die Polster */
export function ballMesh() {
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
