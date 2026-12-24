// Stille Begleiter des Baums. Keiner davon bedeutet etwas, sie wachsen mit oder sind nur manchmal zu sehen:
// - eine kleine Pflanze in ihrem Schälchen neben dem Brett, wie auf Ausstellungen üblich (Shitakusa). Sie kommt etwa
//   mit der Stufe „Bonsai" und wächst dann ganz langsam.
// - Tautropfen auf den Blättern und an ihren Spitzen, morgens
// - Glühwürmchen in Sommernächten
// - ein paar Schneeflocken im Winter

import { cross, lerp, sub, unit, type Vec } from '../body/math.ts'
import { dice } from './plan.ts'
import { CUP_KIND, CUP_MOSS_KIND, GRASS_KIND } from './pot.ts'
import { HEAD } from './glsl.ts'
import { smooth } from './wood.ts'

/** Wo das Schälchen steht, vom Betrachter aus: rechts, vorn. Es dreht sich nicht mit dem Baum. In Schalenbreiten */
export const CUP = { x: -0.87, z: 0.1 }
/** Im Winter ist die Mitte des Steins frei. So weit links von ihr, in Punkten, liegt wieder überall Schnee. */
export const DRIFT = 131
/** Wie groß die kleine Pflanze ist, 0 bis 1: Sie kommt in wenigen Wochen und wächst danach ganz langsam. */
export const cupOf = (n: number) => 0.62 * smooth(42, 60, n) + 0.38 * smooth(50, 220, n)

/** Querschnitt des Schälchens: Halbmesser und Höhe, von unten außen herum bis nach innen */
const BOWL: [number, number][] = [
  [0.03, 0], [0.044, 0], [0.0455, 0.003], [0.046, 0.0075], [0.058, 0.0125], [0.0725, 0.0215], [0.0825, 0.034], [0.087, 0.0465], [0.088, 0.0505], [0.0868, 0.053], [0.0842, 0.0528], [0.082, 0.049], [0.08, 0.04],
]

/** Schälchen, Moos und Gras. Je Punkt wie bei der Schale: Ort (3), Senkrechte (3), was es ist */
export function companion() {
  const points: number[] = []
  const index: number[] = []
  const lathe = (profile: [number, number][], kind: number, sides: number, rough = 0) => {
    const first = points.length / 7
    const at = (i: number, k: number): Vec => {
      const [r, y] = profile[Math.min(profile.length - 1, Math.max(0, i))]
      const a = (k / sides) * 2 * Math.PI
      const wave = 1 + rough * (dice(i * 40 + (k % sides), 301) - 0.5)
      return [Math.cos(a) * r * wave, y * (1 + rough * (dice(i * 40 + (k % sides), 302) - 0.5)), Math.sin(a) * r * wave]
    }
    for (let i = 0; i < profile.length; i++)
      for (let k = 0; k < sides; k++) {
        const n = unit(cross(sub(at(i + 1, k), at(i - 1, k)), sub(at(i, k + 1), at(i, k + sides - 1))))
        points.push(...at(i, k), ...n, kind)
        if (i === profile.length - 1) continue
        const p = first + i * sides + k
        const q = first + i * sides + ((k + 1) % sides)
        index.push(p, p + sides, q, q, p + sides, q + sides)
      }
  }
  lathe(BOWL, CUP_KIND, 30)
  lathe([[0.082, 0.044], [0.07, 0.054], [0.052, 0.064], [0.03, 0.071], [0.001, 0.073]], CUP_MOSS_KIND, 18, 0.16)

  // Das Gras: feine Halme, die nach außen überhängen
  const blades = 30
  for (let b = 0; b < blades; b++) {
    const turn = b * 2.399963 + dice(b, 311) * 0.5
    const outer = Math.sqrt((b + 0.5) / blades)
    const long = lerp(0.24, 0.17, outer) * (0.8 + 0.4 * dice(b, 312))
    const lean = lerp(0.25, 1.05, outer)
    const way: Vec = [Math.cos(turn), 0, Math.sin(turn)]
    const side: Vec = [-way[2], 0, way[0]]
    const steps = 6
    let [out, high] = [0.032 * outer, 0.062]
    for (const face of [1, -1]) {
      const first = points.length / 7
      ;[out, high] = [0.032 * outer, 0.06]
      for (let i = 0; i <= steps; i++) {
        const t = i / steps
        // Er steigt auf und neigt sich zur Spitze hin immer mehr.
        const tilt = lean * (0.25 + 1.55 * t ** 1.4)
        if (i > 0) {
          out += (Math.sin(tilt) * long) / steps
          high += (Math.cos(tilt) * long) / steps
        }
        const wide = 0.0052 * Math.min(1, (1 - t) * 2.2 + 0.26) * (0.6 + 0.4 * Math.min(1, t * 5))
        const n: Vec = [-way[0] * Math.cos(tilt) * face, Math.sin(tilt) * face, -way[2] * Math.cos(tilt) * face]
        for (const s of [-1, 1]) points.push(way[0] * out + side[0] * wide * s, high, way[2] * out + side[2] * wide * s, ...n, GRASS_KIND + t * 0.4)
        if (i === steps) continue
        const p = first + i * 2
        if (face > 0) index.push(p, p + 2, p + 1, p + 1, p + 2, p + 3)
        else index.push(p, p + 1, p + 2, p + 1, p + 3, p + 2)
      }
    }
  }
  return { points: new Float32Array(points), index: new Uint16Array(index) }
}

/**
 * Wo auf einem Blatt Tau liegt, in den Maßen der Blattform (quer, längs), dazu die Größe. Der erste Tropfen hängt an
 * der Spitze. Die übrigen liegen obenauf und haben nur auf den großen Blättern der jungen Pflanze Platz.
 */
export const DROPS = [0, 1, 1, 0.09, 0.55, 0.95, -0.13, 0.38, 0.7, 0.03, 0.76, 0.6, -0.06, 0.62, 0.42, 0.15, 0.34, 0.5]

/**
 * Ein Tautropfen, gezeichnet als Punkt. Wo er sitzt, rechnet das Programm der Blätter aus (LEAF_VERTEX mit DEW). Hier
 * steht nur, wie er aussieht: unten hell, weil sich die Sonne darin bricht, oben dunkel mit einem Glanzpunkt.
 */
export const DEW_FRAGMENT = /* glsl */ `${HEAD}
in float vDrop;
in float vGlint;
flat in float vPx;
out vec4 color;
uniform vec3 uRimTone, uInk;
void main() {
  // Der Tropfen füllt das mittlere Drittel, außen ist Platz für sein Blinken.
  vec2 q = (gl_PointCoord - 0.5) * 6.0;
  float body = length(vec2(q.x * (1.0 + 0.35 * max(-q.y, 0.0)), q.y * (q.y < 0.0 ? 0.78 : 1.0)));
  float w = 3.0 / vPx;
  float in_ = fade(1.0 + w, 1.0 - w, body);
  float light = smoothstep(-0.7, 0.8, q.y + q.x * 0.35);
  vec3 c = mix(mix(uInk, uRimTone, 0.42), uRimTone, light);
  c = mix(c, mix(uInk, uRimTone, 0.2), smoothstep(0.72, 1.0, body) * (1.0 - light) * 0.8);
  c = mix(c, vec3(1.0), fade(0.36, 0.2, length(q - vec2(0.3, -0.35))));
  float a = in_ * mix(0.62, 0.95, light);
  float star = (exp(-abs(q.x) * 7.0 - abs(q.y) * 1.3) + exp(-abs(q.y) * 7.0 - abs(q.x) * 1.3)) * fade(3.0, 1.2, max(abs(q.x), abs(q.y)));
  float s = min(1.0, star * vGlint);
  color = vec4(mix(c, vec3(1.0), s) * max(a, s), max(a, s) * 0.96) * vDrop;
}`

/** Leichter Schneefall um den Baum */
export const FLAKES_VERTEX = /* glsl */ `${HEAD}
uniform mat4 uView;
uniform vec2 uScreen;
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
  // Oben stehen Datum und Flamme: Dort bleibt die Luft frei.
  float below = (0.5 - 0.5 * gl_Position.y / gl_Position.w) * uScreen.y / uPx;
  vAlpha = smoothstep(0.0, 0.12, way) * fade(1.0, 0.8, way) * smoothstep(30.0, 48.0, below);
}`

export const FLAKES_FRAGMENT = /* glsl */ `${HEAD}
in float vAlpha;
out vec4 color;
uniform vec3 uSnowTone;
uniform float uSnow;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = fade(1.0, 0.45, d) * vAlpha * uSnow;
  color = vec4(uSnowTone * a, a);
}`

/** Ein Glühwürmchen: Es treibt langsam um den Baum, glimmt auf und verlischt wieder. */
export const SPARK_VERTEX = /* glsl */ `${HEAD}
uniform mat4 uView;
uniform vec2 uTurn;
uniform float uTime, uPx, uTall, uMany;
out float vLight;
float roll(float a) { return fract(sin(a * 91.7) * 4373.3); }
void main() {
  float i = float(gl_VertexID), t = uTime * (0.8 + 0.4 * roll(i));
  vec3 p = vec3((roll(i + 3.0) - 0.5) * 0.9, 0.1 + 0.46 * roll(i + 5.0), (roll(i + 8.0) - 0.3) * 0.5);
  p += vec3(sin(t * 0.23 + i * 2.1) * 0.13 + sin(t * 0.61 + i) * 0.03, sin(t * 0.31 + i * 1.3) * 0.05 + sin(t * 0.83 + i * 3.0) * 0.012, cos(t * 0.19 + i * 0.7) * 0.13);
  p = vec3(p.x * uTurn.x + p.z * uTurn.y, p.y, p.z * uTurn.x - p.x * uTurn.y) * uTall;
  gl_Position = uView * vec4(p, 1.0);
  float beat = 0.5 + 0.5 * sin(t * 1.15 + i * 2.7 + 1.3 * sin(t * 0.27 + i));
  vLight = pow(beat, 2.5) * clamp(uMany - i, 0.0, 1.0);
  gl_PointSize = 17.0 * uPx * (0.7 + 0.3 * roll(i + 11.0));
}`

export const SPARK_FRAGMENT = /* glsl */ `${HEAD}
in float vLight;
out vec4 color;
uniform vec3 uSpark;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float halo = pow(max(1.0 - d, 0.0), 2.2) * 0.42, core = fade(0.2, 0.08, d);
  float a = (halo + core * 0.9) * vLight;
  color = vec4(mix(uSpark, vec3(1.0), core * 0.55) * a, a * mix(0.35, 1.0, core));
}`
