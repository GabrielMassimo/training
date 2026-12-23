// Zeichnet die stehende Figur der Statistik mit WebGL 2, im selben Bleistift wie die Figur beim Dehnen
// (src/body/scene.ts): Umriss mit einem zweiten Strich, Schraffur, Papierkorn. Dazu kommen gezeichnete
// Linien an festen Stellen des Körpers und die trainierten Muskeln als zarter Aquarellton unter der
// Schraffur. Ohne Zusatzbibliothek. Die Farben liest die Szene aus src/walnut.css.
//
// Drei Durchgänge: Der erste notiert je Bildpunkt, was dort ist (Senkrechte, Teil, Schraffur, Farbe),
// der zweite sucht daraus die Umrisse, der dritte malt das Blatt.

import { build, settle } from '../gl.ts'
import { rgb, SCREEN_VERTEX } from './scene.ts'
import { add, cross, lookAt, matMul, mul, perspective, sub, unit, type Mat4, type Vec } from './math.ts'
import type { Muscle } from '../muscles.ts'
import { MUSCLE_ORDER } from './muscles3d.ts'
import { STROKE_FLOATS, type Figure } from './stand.ts'

export interface FigureView {
  /** Blickrichtung in Grad um die Figur herum: 0 = von vorn, 180 = von hinten */
  around: number
  /** Auf welche Höhe der Blick zielt, in Metern */
  height: number
  /** 1 = ganze Figur, 2 = doppelt so nah */
  near: number
  /** So viele Meter müssen in der Breite mindestens zu sehen sein. */
  wide: number
  /** Je Muskel (Platz in MUSCLE_ORDER): wie kräftig die Farbe ist, 0 bis 1 */
  wash: Float32Array
  /** Je Muskel: wie weit die Farbe von der Mitte zum Rand gezogen ist, 0 bis 1 */
  spread: Float32Array
}
export interface FigureScene {
  draw: (view: FigureView) => void
  /** Welcher Muskel an dieser Stelle des Felds zu sehen ist (CSS-Pixel von links oben). null = keiner */
  muscleAt: (x: number, y: number) => Muscle | null
  /** Zeichnet ab jetzt gröber, für Geräte, die sonst nicht mitkommen. false = gröber geht es nicht */
  coarser: () => boolean
  dispose: () => void
}

/** Bildpunkte je CSS-Pixel: feine Striche brauchen viele. Kommt das Gerät nicht mit, werden es weniger. */
const MIN_RATIO = 2
const RATIOS = [3, 2, 1.5]
/** Die Kamera steht weit weg und schaut durch ein langes Objektiv, wie jemand, der zeichnet. */
const DISTANCE = 6
const NEAR = 4
const FAR = 9
/** So viel Höhe in Metern passt bei `near` 1 ins Bild */
const HIGH = 2.0
/** Der Blick kommt leicht von oben, in Grad. */
const ABOVE = 5
/** Die Schraffur haftet an festen Richtungen rund um die Figur, alle so viele Grad eine, siehe BODY_FRAGMENT. */
const STEP = 45
/** Halbmesser des Kreises, auf dem die Figur steht, in Metern */
const RING = 0.42
/** So groß ist die Stelle, die ein Finger trifft, in CSS-Pixeln */
const TOUCH = 9

/**
 * Zufall und weicher Zufall. Anders als beim Dehnen aus ganzen Zahlen gerechnet: Mit Kommazahlen kommt
 * je nach Gerät an benachbarten Stellen nicht genau dasselbe heraus, und auf ruhigen Flächen erscheinen
 * Kästchen.
 */
const NOISE = /* glsl */ `
float dice(vec2 p) {
  highp uvec2 q = uvec2(ivec2(p)) * uvec2(1597334673u, 3812015801u);
  highp uint n = (q.x ^ q.y) * 1597334673u;
  return float(n >> 8u) / 16777216.0;
}
float soft(vec2 p) {
  vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(dice(i), dice(i + vec2(1, 0)), f.x), mix(dice(i + vec2(0, 1)), dice(i + vec2(1, 1)), f.x), f.y);
}
float dice3(vec3 p) {
  highp uvec3 q = uvec3(ivec3(p)) * uvec3(1597334673u, 3812015801u, 2798796415u);
  highp uint n = (q.x ^ q.y ^ q.z) * 1597334673u;
  return float(n >> 8u) / 16777216.0;
}
float soft3(vec3 p) {
  vec3 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(dice3(i), dice3(i + vec3(1, 0, 0)), f.x), mix(dice3(i + vec3(0, 1, 0)), dice3(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(dice3(i + vec3(0, 0, 1)), dice3(i + vec3(1, 0, 1)), f.x), mix(dice3(i + vec3(0, 1, 1)), dice3(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
`

/**
 * Schraffur: bis zu drei Lagen Striche übereinander, je dunkler, desto mehr und desto breiter.
 * Feiner als beim Dehnen, weil hier der ganze Körper aufrecht ins Bild passen muss.
 * `share` = wie viele der Striche da sind, 0 bis 1. Beim Überblenden kommt und geht Strich für Strich.
 */
const HATCH = /* glsl */ `
float hatch(vec2 p, float tone, vec3 angles, float gap, float share) {
  float sum = 0.0;
  for (int k = 0; k < 3; k++) {
    float a = angles[k];
    vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * p;
    q.y += (soft(q * vec2(0.03, 0.05) + float(k) * 9.0) - 0.5) * 2.2;
    float row = floor(q.y / gap);
    float along = soft(vec2(q.x * 0.05 + dice(vec2(row, float(k))) * 40.0, row * 3.1));
    float off = abs(fract(q.y / gap) - 0.5) * 2.0;
    float need = tone - float(k) * 0.32 + (along - 0.5) * 0.3 * smoothstep(0.02, 0.2, tone);
    float w = clamp(need, 0.0, k == 0 ? 0.66 : k == 1 ? 0.46 : 0.34);
    float stay = smoothstep(0.0, 0.35, share * 1.35 - dice(vec2(row, float(k) + 5.0)));
    float press = (0.46 + 0.36 * clamp(tone, 0.0, 1.0)) * (0.78 + 0.44 * along);
    float line = smoothstep(w + 0.18, w - 0.18, off) * smoothstep(0.03, 0.16, need) * press * stay;
    // Wo sich Striche kreuzen, wird es dunkler.
    sum = 1.0 - (1.0 - sum) * (1.0 - line * (k == 0 ? 1.0 : 0.6));
  }
  return sum;
}
`

const BODY_VERTEX = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec3 aPlace;
layout(location = 1) in vec3 aNormal;
/** Licht, Rinne, Muskel, Nachbarmuskel */
layout(location = 2) in vec4 aMarkA;
/** Abstand zum Rand des Muskels, Teil, Kraft der Farbe */
layout(location = 3) in vec4 aMarkB;
uniform mat4 uView;
uniform float uWash[${MUSCLE_ORDER.length + 1}];
uniform float uSpread[${MUSCLE_ORDER.length + 1}];
out vec3 vPos;
out vec3 vNor;
out vec4 vMark;
flat out int vPart;
${NOISE}
void main() {
  vPos = aPlace;
  vNor = aNormal;
  vPart = int(aMarkB.y * 255.0 + 0.5);
  int own = int(aMarkA.z * 255.0 + 0.5);
  int next = int(aMarkA.w * 255.0 + 0.5);
  // Abstand zum Rand in Millimetern. Der Rand ist nie ganz gerade, wie bei Farbe auf Papier.
  float rim = aMarkB.x * 255.0 * 0.25 + (soft3(aPlace * 18.0) - 0.5) * 4.0 + (soft3(aPlace * 47.0 + 21.0) - 0.5) * 3.0;
  // Die Farbe zieht aus der Mitte des Muskels nach außen.
  float dry = (1.0 - uSpread[own]) * 24.0;
  float wash = uWash[own] * smoothstep(dry - 6.5, dry + 6.5 + dry * 0.5, rim);
  // Am Rand gehen zwei Muskeln weich ineinander über. Dazwischen bleibt ein Hauch heller.
  wash += uWash[next] * uSpread[next] * smoothstep(6.5, -6.5, rim);
  wash *= 1.0 - 0.4 * smoothstep(6.0, 0.0, rim);
  // Zu den Sehnen hin läuft die Farbe aus, siehe strength in src/body/stand.ts.
  wash *= aMarkB.z;
  // Hände sind klein: Dort drückt der Stift kaum auf, sonst liefen die Finger zusammen.
  float hand = smoothstep(0.94, 0.88, aPlace.y) * smoothstep(0.23, 0.27, abs(aPlace.x)) * step(0.6, aPlace.y);
  vMark = vec4(aMarkA.xy, wash, hand);
  // Die Hand zittert etwas: Der Umriss ist nie ganz glatt. Das haftet am Körper und wandert mit ihm.
  float shake = (soft3(aPlace * 14.0) - 0.5) * 0.006 + (soft3(aPlace * 37.0 + 5.0) - 0.5) * 0.0025;
  gl_Position = uView * vec4(aPlace + aNormal * shake, 1.0);
}`

// Erster Durchgang. Er malt noch nichts, sondern notiert für jeden Bildpunkt:
// layer0 = Senkrechte (2), Druck des Stifts, gezeichnete Striche
// layer1 = Teil, Schraffur, Farbe, Ton
const BODY_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
in vec3 vPos;
in vec3 vNor;
in vec4 vMark;
flat in int vPart;
layout(location = 0) out vec4 layer0;
layout(location = 1) out vec4 layer1;
${NOISE}
${HATCH}
uniform vec3 uRight, uUp, uSun, uFace;
/** Blickrichtung um die Figur herum, gezählt in Schritten von ${STEP} Grad */
uniform float uTurn;
/** CSS-Pixel je Meter, solange die ganze Figur zu sehen ist */
uniform float uScale;
void main() {
  vec3 n = normalize(vNor);
  bool hair = vPart == 2, shorts = vPart == 3;
  float light = smoothstep(-0.3, 0.8, dot(n, uSun));
  float open = vMark.x, hollow = vMark.y * 2.0 - 1.0;
  float shade = 1.0 - light * mix(0.6, 1.0, smoothstep(0.3, 0.85, open));
  float tone = hair ? 0.5 + shade * 0.6 : shorts ? 0.17 + shade * 0.5 : max(shade * 0.72 - 0.2, 0.0);
  tone += smoothstep(0.55, 0.12, open) * (shorts ? 0.16 : 0.22);
  // Rinnen zwischen den Muskeln werden dunkler, Wölbungen bleiben hell.
  float face = hair ? 0.0 : smoothstep(0.13, 0.1, length(vPos - uFace));
  // Vorn am Hals liegen die Rinnen so dicht, dass sie zu Flecken zusammenliefen.
  float neck = smoothstep(1.45, 1.49, vPos.y) * smoothstep(1.61, 1.57, vPos.y) * smoothstep(-0.04, 0.02, vPos.z);
  float relief = (hair ? 0.0 : shorts ? 0.4 : 0.75) * (1.0 - 0.75 * max(face, neck));
  tone += max(-hollow - 0.05, 0.0) * relief - max(hollow, 0.0) * relief * 0.3;
  // Das Gesicht bleibt frei, damit die Figur niemand Bestimmtes ist. Von der Stirn läuft Schraffur aus.
  vec3 f = vPos - uFace;
  tone += face * smoothstep(-0.03, 0.075, f.y) * 0.24;
  tone = max(tone, 0.0) * (1.0 - 0.45 * vMark.w);

  vec3 angles = vec3(0.92, 0.55, -0.5) + (shorts ? vec3(0.35, -0.2, 0.2) : vec3(0.0));
  float gap = hair ? 1.9 : 2.15;
  // Die Striche biegen sich etwas um die Form.
  float bend = hair ? 7.0 : shorts ? 0.4 : 1.2;
  // Die Schraffur liegt fest auf dem Körper, sonst liefe er beim Drehen durch ein stehendes Muster. Dafür
  // wird sie aus ${360 / STEP} festen Richtungen rund um die Figur auf sie gelegt. Welche gilt, richtet sich nach
  // dem Blick und danach, wohin die Oberfläche zeigt: So legen sich die Striche um die Rundungen, und beim
  // Drehen wandert der Wechsel von einer Richtung zur nächsten über den Körper, statt überall zugleich zu springen.
  float lean = asin(clamp(dot(n, uRight), -1.0, 1.0)) / ${((STEP * Math.PI) / 180).toFixed(7)};
  float turn = uTurn + lean * 0.4 + (soft3(vPos * 6.0) - 0.5) * 0.4;
  float share = smoothstep(0.3, 0.7, fract(turn));
  vec3 q = (vPos + n * bend / uScale) * uScale;
  float lead = 0.0;
  for (int i = 0; i < 2; i++) {
    float part = i == 0 ? 1.0 - share : share;
    if (part <= 0.0) continue;
    float way = mod(floor(turn) + float(i), ${360 / STEP}.0);
    float s = way * ${((STEP * Math.PI) / 180).toFixed(7)};
    lead = max(lead, hatch(vec2(q.x * cos(s) - q.z * sin(s), q.y) + way * 31.0, tone, angles, gap, part));
  }

  layer0 = vec4(vec2(dot(n, uRight), dot(n, uUp)) * 0.5 + 0.5, soft3(vPos * 15.0 + 3.0) * (1.0 - 0.8 * vMark.w), 0.0);
  // Im Licht ist die Farbe dünner, im Schatten satter. So bleibt der Muskel rund. Dazu ist sie wolkig, wie
  // von einem nassen Pinsel. Auch das haftet am Körper und wandert mit ihm.
  float cloud = soft3(vPos * 17.0 + 3.0) * 0.6 + soft3(vPos * 43.0 + 8.0) * 0.4;
  float wash = vMark.z * (0.7 + 0.42 * shade) * (0.78 + 0.44 * cloud);
  layer1 = vec4(float(vPart) / 16.0, lead, clamp(wash, 0.0, 1.0), tone * 0.5);
}`

// Die gezeichneten Linien: schmale Bänder, die sich immer zum Betrachter drehen
const STROKE_VERTEX = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPlace;
layout(location = 1) in vec3 aAlong;
layout(location = 2) in vec3 aNormal;
/** Seite, Breite, Druck */
layout(location = 3) in vec3 aPen;
uniform mat4 uView;
uniform vec3 uAhead;
uniform vec2 uField;
uniform float uSize;
out float vAcross;
out float vPress;
out vec3 vPos;
${NOISE}
void main() {
  vec3 p = aPlace + (vec3(soft3(aPlace * 26.0), soft3(aPlace * 26.0 + 7.0), soft3(aPlace * 26.0 + 13.0)) - 0.5) * 0.0045;
  vec4 at = uView * vec4(p + aNormal * 0.0025, 1.0);
  vec4 to = uView * vec4(p + aNormal * 0.0025 + aAlong, 1.0);
  vec2 way = (to.xy / to.w - at.xy / at.w) * uField;
  way = length(way) < 1e-4 ? vec2(1.0, 0.0) : normalize(way);
  // Von der Seite gesehen läuft die Linie aus.
  float facing = smoothstep(0.08, 0.4, dot(aNormal, uAhead));
  float wide = (aPen.y * (0.75 + 0.5 * soft3(aPlace * 19.0 + 40.0)) + 0.35) * uSize;
  at.xy += vec2(-way.y, way.x) * aPen.x * wide / uField * at.w;
  at.z -= 0.0012 * at.w;
  gl_Position = at;
  vAcross = aPen.x * wide;
  vPress = aPen.z * facing * (0.72 + 0.56 * soft3(aPlace * 33.0 + 9.0));
  vPos = vec3(wide, 0.0, 0.0);
}`
const STROKE_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in float vAcross;
in float vPress;
in vec3 vPos;
layout(location = 0) out vec4 layer0;
layout(location = 1) out vec4 layer1;
void main() {
  layer0 = vec4(0.0, 0.0, 0.0, vPress * smoothstep(vPos.x, vPos.x - 0.55, abs(vAcross)));
  layer1 = vec4(0.0);
}`

// Der Boden: ein weicher Schatten unter den Füßen und ein dünner Kreis, auf dem sich die Figur dreht
const FLOOR_VERTEX = /* glsl */ `#version 300 es
precision highp float;
uniform mat4 uView;
out vec2 vPos;
void main() {
  vPos = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 1.3 - 0.65;
  gl_Position = uView * vec4(vPos.x, 0.0, vPos.y, 1.0);
}`
const FLOOR_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
in vec2 vPos;
layout(location = 0) out vec4 layer0;
layout(location = 1) out vec4 layer1;
${NOISE}
${HATCH}
uniform vec3 uSun, uAhead;
uniform float uPx, uRing;
uniform vec2 uMiddle;
float foot(vec2 p, vec2 at, vec2 way) {
  p -= at;
  return length(vec2(dot(p, vec2(way.y, -way.x)) / 0.062, dot(p, way) / 0.145));
}
void main() {
  // Zwei Schuhgrößen Schatten, dazu ein breiter, blasser, vom Licht weg gezogen
  vec2 away = -normalize(uSun.xz);
  float near = min(foot(vPos - away * 0.012, vec2(0.165, 0.075), vec2(0.38, 0.92)), foot(vPos - away * 0.012, vec2(-0.115, 0.035), vec2(-0.24, 0.97)));
  float tone = smoothstep(1.35, 0.7, near) * 0.75;
  vec2 q = vPos - away * 0.11 - vec2(0.02, 0.02);
  float wide = length(vec2(dot(q, away) / 0.33, dot(q, vec2(away.y, -away.x)) / 0.2));
  tone = max(tone, smoothstep(1.0, 0.25, wide) * 0.36);
  float lead = tone > 0.01 ? hatch(gl_FragCoord.xy / uPx - uMiddle, tone, vec3(0.1, 0.28, 0.5), 2.1, 1.0) : 0.0;
  // Der Kreis ist freihändig in einem Zug gezogen: Anfang und Ende laufen ein Stück nebeneinander her. An
  // dieser Stelle sieht man, dass er sich mitdreht. Er ist überall gleich dünn, auch wo er flach im Bild liegt.
  float r = length(vPos) + (soft(vPos * 7.0 + 4.0) - 0.5) * 0.01;
  float px = max(fwidth(length(vPos)), 1e-5) * uPx;
  float a = fract(atan(vPos.x, vPos.y) / 6.2831853 - 0.09);
  float ring = 0.0;
  for (int i = 0; i < 2; i++) {
    float t = a + float(i);
    float press = smoothstep(0.0, 0.07, t) * smoothstep(1.13, 1.02, t);
    float d = abs(r - uRing - 0.026 * (t - 0.5)) / px;
    ring = max(ring, smoothstep(0.42 + 0.5 * press, 0.42 * press - 0.1, d) * press);
  }
  ring *= 0.44 + 0.3 * soft(vPos * 14.0);
  layer0 = vec4(0.5, 0.5, 0.5, ring);
  layer1 = vec4(0.0, lead, 0.0, tone * 0.5);
}`

// Zweiter Durchgang: Wo verläuft ein Umriss? Er gehört immer zu dem, was weiter vorn liegt.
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
  return ${(2 * NEAR * FAR).toFixed(2)} / (${(FAR + NEAR).toFixed(2)} - d * ${(FAR - NEAR).toFixed(2)});
}
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  int id = idAt(c);
  edge = vec4(0.0, 0.0, texelFetch(uLayer0, c, 0).b, 0.0);
  if (id == 0) return;
  ivec2 way[4] = ivec2[4](ivec2(1, 0), ivec2(0, 1), ivec2(1, 1), ivec2(1, -1));
  float z = farAt(c);
  int reach = int(uPx + 0.5);
  for (int i = 0; i < 4; i++) {
    int a = idAt(c + way[i]), b = idAt(c - way[i]);
    if (i < 2) {
      float za = farAt(c + way[i]), zb = farAt(c - way[i]);
      if (a == 0 || b == 0) edge.r = 1.0;
      // Am Haaransatz nur eine zarte Linie, sonst sähen die Haare aus wie eine Kappe.
      if ((a != 0 && a != id && z < za) || (b != 0 && b != id && z < zb)) edge.g = max(edge.g, a == 2 || b == 2 || id == 2 ? 0.45 : 1.0);
      if (a == id && b == id) edge.g = max(edge.g, smoothstep(0.006, 0.014, za + zb - 2.0 * z));
    }
    ivec2 step_ = i < 2 ? way[i] * reach : ivec2(round(vec2(way[i]) * uPx * 0.7071));
    if (idAt(c + step_) == id && idAt(c - step_) == id) {
      vec2 turn = texelFetch(uLayer0, inside(c - step_), 0).xy - texelFetch(uLayer0, inside(c + step_), 0).xy;
      edge.a = max(edge.a, dot(turn, normalize(vec2(way[i]))) * 2.0);
    }
  }
}`

// Dritter Durchgang: das fertige Blatt. Das Papier hat ein feines Korn, das Strich und Farbe aufraut.
const PAPER_FRAGMENT = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uLayer0, uLayer1, uEdge;
uniform vec3 uGround, uPencil, uWashLight, uWashDeep;
uniform vec2 uMiddle, uSizeAll;
uniform ivec2 uMost;
uniform float uPx;
/** 0 = ganze Figur, 1 = nah heran */
uniform float uClose;
out vec4 color;
${NOISE}
/** Ist in der Nähe überhaupt eine Linie? Eine verkleinerte Fassung der Linien beantwortet das schnell. */
bool near(vec2 at) {
  vec2 size = vec2(textureSize(uEdge, 0));
  vec4 e = textureLod(uEdge, (at + 2.0) / size, 3.0) + textureLod(uEdge, (at - 2.0) / size, 3.0);
  return e.r + e.g > 0.0;
}
float cover(float d, float w) { return smoothstep(w + 0.24, w - 0.24, d); }
float washAt(vec2 at) { return textureLod(uLayer1, at / vec2(textureSize(uLayer1, 0)), 0.0).b; }
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec2 p = gl_FragCoord.xy / uPx;
  vec4 layer1 = texelFetch(uLayer1, c, 0);
  vec4 own = texelFetch(uEdge, c, 0);
  float line = max(texelFetch(uLayer0, c, 0).a, smoothstep(0.42, 0.75, own.a) * mix(0.25, 0.6, smoothstep(0.08, 0.25, own.b)));

  if (near(gl_FragCoord.xy)) {
    int r = int(ceil(1.4 * uPx));
    for (int y = -r; y <= r; y++) for (int x = -r; x <= r; x++) {
      float d = length(vec2(x, y)) / uPx;
      if (d > 1.5) continue;
      vec4 e = texelFetch(uEdge, clamp(c + ivec2(x, y), ivec2(0), uMost), 0);
      if (e.r + e.g == 0.0) continue;
      float w = mix(0.3, 1.0, e.b);
      line = max(line, max(e.r * cover(d, w * 1.05), e.g * cover(d, w * 0.6)));
    }
  }
  // Ein zweiter, leicht versetzter Strich am Umriss, wie beim Skizzieren
  vec2 q = p - uMiddle;
  vec2 beside = gl_FragCoord.xy + (vec2(soft(q * 0.026 + 90.0), soft(q * 0.026 + 120.0)) - 0.5) * 4.6 * uPx;
  if (near(beside)) {
    int r = int(ceil(0.6 * uPx));
    for (int y = -r; y <= r; y++) for (int x = -r; x <= r; x++) {
      vec4 e = texelFetch(uEdge, clamp(ivec2(beside) + ivec2(x, y), ivec2(0), uMost), 0);
      // An den Händen, wo der Stift kaum aufdrückt, bleibt er fast weg.
      if (e.r > 0.0) line = max(line, cover(length(vec2(x, y)) / uPx, 0.36) * min(0.5, 0.1 + e.b));
    }
  }

  float grain = soft(p * 1.3) * 0.5 + soft(p * 2.73 + 3.7) * 0.27 + soft(p * 5.6 + 9.1) * 0.23;
  float lead = layer1.g * smoothstep(0.2, 0.55, grain + layer1.a * 0.5);
  line *= mix(0.6, 1.0, smoothstep(0.3, 0.5, grain));

  vec3 result = uGround;
  float wash = 0.0;
  if (layer1.r > 0.0) {
    // Wasserfarbe: Der Rand verläuft unruhig, dort sammelt sich etwas mehr Farbe, und das Korn schaut durch.
    vec2 drift = (vec2(soft(p * 0.4 + 11.0), soft(p * 0.4 + 47.0)) - 0.5) * 1.2 * uPx;
    vec2 at = gl_FragCoord.xy + drift;
    float here = washAt(at), wide = 0.0;
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.7853982 + 0.3;
      vec2 o = vec2(cos(a), sin(a)) * uPx;
      here += washAt(at + o * 0.8) * 0.5;
      wide += washAt(at + o * 3.4);
    }
    here /= 5.0;
    wide /= 8.0;
    float pool = clamp((here - wide) * 1.5, 0.0, 0.3);
    wash = here * (0.95 + pool);
    wash = clamp(wash * mix(0.82, 1.08, smoothstep(0.25, 0.65, grain)), 0.0, 1.0);
    result = wash < 0.5 ? mix(uGround, uWashLight, wash * 2.0) : mix(uWashLight, uWashDeep, wash * 2.0 - 1.0);
  }
  vec3 ink = mix(uPencil, uWashDeep * 0.4, min(wash * 1.1, 0.6));
  result = mix(result, ink, lead * 0.74);
  result = mix(result, uPencil * 0.88, line * 0.92);
  // Zum Rand des Felds hin läuft die Zeichnung ins leere Blatt aus. Das ist nur beim Herangehen zu sehen.
  vec2 rim = min(gl_FragCoord.xy, uSizeAll - gl_FragCoord.xy) / uPx;
  float ends = mix(1.0, smoothstep(0.0, 26.0, min(rim.x, rim.y) + (soft(p * 0.12) - 0.5) * 16.0), uClose);
  color = vec4(mix(uGround, result, ends), 1.0);
}`

const COLORS = {
  uGround: '--wn-cream',
  uPencil: '--wn-pencil',
  uWashLight: '--wn-wash',
  uWashDeep: '--wn-wash-deep',
}

/**
 * Bereitet alles zum Zeichnen vor. Liefert null, wenn das Gerät kein WebGL 2 kann oder die Zeichnung inzwischen
 * nicht mehr gebraucht wird (`wanted`).
 */
export async function createFigureScene(
  canvas: HTMLCanvasElement,
  figure: Figure,
  wanted = () => true,
): Promise<FigureScene | null> {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false })
  if (!gl) return null
  const body = build(gl, BODY_VERTEX, BODY_FRAGMENT)
  const pen = build(gl, STROKE_VERTEX, STROKE_FRAGMENT)
  const floor = build(gl, FLOOR_VERTEX, FLOOR_FRAGMENT)
  const edges = build(gl, SCREEN_VERTEX, EDGE_FRAGMENT)
  const paper = build(gl, SCREEN_VERTEX, PAPER_FRAGMENT)
  if (!(await settle(gl, [body, pen, floor, edges, paper], wanted))) return null

  const buffers: WebGLBuffer[] = []
  const buffer = (target: number, data: ArrayBufferView) => {
    const b = gl.createBuffer()
    buffers.push(b)
    gl.bindBuffer(target, b)
    gl.bufferData(target, data, gl.STATIC_DRAW)
  }
  const bodyArray = gl.createVertexArray()
  gl.bindVertexArray(bodyArray)
  buffer(gl.ARRAY_BUFFER, figure.place)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0)
  buffer(gl.ARRAY_BUFFER, figure.normal)
  gl.enableVertexAttribArray(1)
  gl.vertexAttribPointer(1, 3, gl.BYTE, true, 4, 0)
  buffer(gl.ARRAY_BUFFER, figure.marks)
  gl.enableVertexAttribArray(2)
  gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 8, 0)
  gl.enableVertexAttribArray(3)
  gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, 8, 4)
  buffer(gl.ELEMENT_ARRAY_BUFFER, figure.index)
  const penArray = gl.createVertexArray()
  gl.bindVertexArray(penArray)
  buffer(gl.ARRAY_BUFFER, figure.strokes)
  for (let i = 0; i < 4; i++) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i, 3, gl.FLOAT, false, STROKE_FLOATS * 4, i * 12)
  }
  buffer(gl.ELEMENT_ARRAY_BUFFER, figure.strokeIndex)
  gl.bindVertexArray(null)

  // Die Zwischenbilder: zwei Schichten, Tiefe und Linien. So groß wie das Feld auf dem Bildschirm,
  // aufgerundet auf Vielfache von 8. Sonst gehen beim Verkleinern der Linien einzelne Spalten verloren.
  const layers = [0, 1, 2, 3].map((unit) => {
    const t = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, t)
    for (const name of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, name, unit === 1 ? gl.LINEAR : gl.NEAREST)
    for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE)
    return t
  })
  gl.activeTexture(gl.TEXTURE3)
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
      gl.activeTexture(gl.TEXTURE0 + i)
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
  const ground = colors[0][1]

  let grade = 0
  let last: { camera: Mat4; w: number; h: number } | null = null
  return {
    muscleAt(x, y) {
      if (!last) return null
      const { camera: m, w, h } = last
      // Von den Punkten rund um die Fingerspitze zählt je Muskel der Umkreis, vorn liegende am meisten.
      const { place, marks, count } = figure
      let front = Infinity
      const found: { id: number; deep: number; far: number }[] = []
      for (let i = 0; i < count; i++) {
        const [px, py, pz] = [place[i * 3], place[i * 3 + 1], place[i * 3 + 2]]
        const deep = m[3] * px + m[7] * py + m[11] * pz + m[15]
        const dx = (((m[0] * px + m[4] * py + m[8] * pz + m[12]) / deep + 1) * w) / 2 - x
        const dy = ((1 - (m[1] * px + m[5] * py + m[9] * pz + m[13]) / deep) * h) / 2 - y
        const far = Math.hypot(dx, dy)
        if (far > TOUCH) continue
        front = Math.min(front, deep)
        found.push({ id: marks[i * 8 + 2], deep, far })
      }
      const votes = new Map<number, number>()
      for (const { id, deep, far } of found)
        if (id > 0 && deep < front + 0.05) votes.set(id, (votes.get(id) ?? 0) + 1 - far / TOUCH)
      const best = [...votes].sort((a, b) => b[1] - a[1])[0]
      return best ? MUSCLE_ORDER[best[0] - 1] : null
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
      if (w === 0 || h === 0 || gl.isContextLost()) return
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      const a = (view.around * Math.PI) / 180
      const b = (ABOVE * Math.PI) / 180
      const target: Vec = [0, view.height, 0]
      const eye = add(target, mul([Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)], DISTANCE))
      // In einer schmalen Spalte geht der Blick so weit zurück, dass alles Wichtige hineinpasst.
      const near = Math.min(view.near, (HIGH * w) / h / view.wide)
      const fov = (Math.atan(HIGH / near / 2 / DISTANCE) * 360) / Math.PI
      const camera = matMul(perspective(fov, w / h, NEAR, FAR), lookAt(eye, target))
      last = { camera, w: w / ratio, h: h / ratio }
      const ahead = unit(sub(eye, target))
      const right = unit([ahead[2], 0, -ahead[0]])
      const up = cross(ahead, right)
      // Das Licht kommt immer von links oben, wie am Zeichentisch.
      const sun = unit(add(add(mul(right, -0.62), mul(up, 0.72)), mul(ahead, 0.55)))
      const scale = (h / ratio / HIGH) * near

      resize(w, h)
      gl.enable(gl.DEPTH_TEST)
      gl.disable(gl.CULL_FACE)
      gl.bindFramebuffer(gl.FRAMEBUFFER, first)
      gl.viewport(0, 0, w, h)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)

      gl.useProgram(body.program)
      gl.uniformMatrix4fv(body.at('uView'), false, camera)
      gl.uniform1fv(body.at('uWash'), view.wash)
      gl.uniform1fv(body.at('uSpread'), view.spread)
      gl.uniform3fv(body.at('uRight'), right)
      gl.uniform3fv(body.at('uUp'), up)
      gl.uniform3fv(body.at('uSun'), sun)
      gl.uniform3fv(body.at('uFace'), [0.008, 1.64, 0.071])
      gl.uniform1f(body.at('uScale'), h / ratio / HIGH)
      // Auch nach vielen Umdrehungen bleibt die Zahl klein und damit genau.
      gl.uniform1f(body.at('uTurn'), (((view.around % 360) + 360) % 360) / STEP)
      gl.bindVertexArray(bodyArray)
      gl.drawElements(gl.TRIANGLES, figure.index.length, gl.UNSIGNED_INT, 0)

      gl.useProgram(floor.program)
      gl.uniformMatrix4fv(floor.at('uView'), false, camera)
      gl.uniform3fv(floor.at('uSun'), sun)
      gl.uniform3fv(floor.at('uAhead'), ahead)
      gl.uniform1f(floor.at('uPx'), ratio)
      gl.uniform1f(floor.at('uRing'), RING)
      gl.uniform2f(floor.at('uMiddle'), w / ratio / 2, 0)
      gl.bindVertexArray(null)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

      // Die Linien kommen nur dort dazu, wo sie dunkler sind. Alles andere in den Schichten bleibt stehen.
      gl.enable(gl.BLEND)
      gl.blendEquation(gl.MAX)
      gl.depthMask(false)
      gl.useProgram(pen.program)
      gl.uniformMatrix4fv(pen.at('uView'), false, camera)
      gl.uniform3fv(pen.at('uAhead'), ahead)
      gl.uniform2f(pen.at('uField'), w / ratio / 2, h / ratio / 2)
      gl.uniform1f(pen.at('uSize'), 0.75 + 0.25 * near)
      gl.bindVertexArray(penArray)
      gl.drawElements(gl.TRIANGLES, figure.strokeIndex.length, gl.UNSIGNED_SHORT, 0)
      gl.bindVertexArray(null)
      gl.depthMask(true)
      gl.disable(gl.BLEND)
      gl.disable(gl.DEPTH_TEST)

      gl.bindFramebuffer(gl.FRAMEBUFFER, second)
      gl.useProgram(edges.program)
      gl.uniform1i(edges.at('uLayer0'), 0)
      gl.uniform1i(edges.at('uLayer1'), 1)
      gl.uniform1i(edges.at('uDepth'), 2)
      gl.uniform1f(edges.at('uPx'), ratio)
      gl.uniform2i(edges.at('uMost'), w - 1, h - 1)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.activeTexture(gl.TEXTURE3)
      gl.generateMipmap(gl.TEXTURE_2D)

      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.clearColor(ground[0], ground[1], ground[2], 1)
      gl.clear(gl.COLOR_BUFFER_BIT)
      // Neben der Figur ist nur leeres Blatt, das muss niemand Punkt für Punkt ausrechnen.
      const wide = Math.min(w, Math.ceil(1.16 * scale * ratio))
      gl.enable(gl.SCISSOR_TEST)
      gl.scissor(Math.floor((w - wide) / 2), 0, wide, h)
      gl.useProgram(paper.program)
      gl.uniform1i(paper.at('uLayer0'), 0)
      gl.uniform1i(paper.at('uLayer1'), 1)
      gl.uniform1i(paper.at('uEdge'), 3)
      gl.uniform1f(paper.at('uPx'), ratio)
      gl.uniform2i(paper.at('uMost'), w - 1, h - 1)
      gl.uniform2f(paper.at('uSizeAll'), w, h)
      gl.uniform1f(paper.at('uClose'), Math.min(1, Math.max(0, (view.near - 1) * 5)))
      gl.uniform2f(paper.at('uMiddle'), w / ratio / 2, h / ratio / 2)
      for (const [name, value] of colors) gl.uniform3fv(paper.at(name), value)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.disable(gl.SCISSOR_TEST)
    },
    dispose() {
      for (const p of [body, pen, floor, edges, paper]) gl.deleteProgram(p.program)
      for (const b of buffers) gl.deleteBuffer(b)
      for (const t of layers) gl.deleteTexture(t)
      for (const f of [first, second]) gl.deleteFramebuffer(f)
      // Den Speicher der Grafikeinheit erst freigeben, wenn das Feld wirklich weg ist.
      window.setTimeout(() => {
        if (!canvas.isConnected) gl.getExtension('WEBGL_lose_context')?.loseContext()
      })
    },
  }
}
