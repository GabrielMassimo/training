// Der Schatten von Schale, Brett und Baum auf dem Stein. Der Stein selbst steht im Bild dahinter, hier entsteht nur
// ein durchsichtiger Ton darüber.
//
// Das Schattenbild der Szene (aus der Sicht des Lichts) zeigt schon, wo etwas im Weg ist. Hier wird es klein
// nachgezeichnet, sortiert danach, wie hoch das Hindernis über dem Stein liegt: Rot dicht darüber, Grün auf halber
// Höhe, Blau die Krone. Danach wird es weich, je höher, desto mehr. So hat das Brett eine klare Kante und die Krone nur
// einen Hauch, wie in echtem Licht.

import type { Vec } from '../body/math.ts'
import { HEAD, NOISE } from './glsl.ts'

/** Seitenlänge des kleinen Schattenbilds */
export const SOFT = 192

/** Ein Dreieck über das ganze Bild */
export const SCREEN_VERTEX = /* glsl */ `${HEAD}
out vec2 vAt;
void main() {
  vAt = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(vAt * 2.0 - 1.0, 0.999, 1.0);
}`

export const SORT_FRAGMENT = /* glsl */ `${HEAD}
in vec2 vAt;
out vec4 color;
uniform highp sampler2DShadow uShadow;
/** Wie weit der Stein an dieser Stelle vom Licht weg ist, und ab wann etwas auf halber Höhe oder oben liegt */
uniform vec3 uStone;
uniform vec2 uSteps;
void main() {
  float stone = min(dot(uStone, vec3(vAt, 1.0)), 1.0) - 0.0008;
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 q = vAt + (vec2(i & 1, i >> 1) - 0.5) / ${SOFT}.0 * 0.55;
    vec3 free = vec3(texture(uShadow, vec3(q, stone)), texture(uShadow, vec3(q, stone - uSteps.x)), texture(uShadow, vec3(q, stone - uSteps.y)));
    sum += vec3(free.y - free.x, free.z - free.y, 1.0 - free.z);
  }
  color = vec4(sum * 0.25, 1.0);
}`

export const BLUR_FRAGMENT = /* glsl */ `${HEAD}
in vec2 vAt;
out vec4 color;
uniform sampler2D uImage;
uniform vec2 uWay;
void main() {
  vec3 sum = texture(uImage, vAt).rgb, all = vec3(1.0);
  for (int i = 1; i < 5; i++) {
    float x = float(i) * float(i);
    vec3 much = exp(-x * vec3(2.6, 1.3, 0.46));
    vec2 way = uWay * float(i) * 1.6;
    sum += much * (texture(uImage, vAt + way).rgb + texture(uImage, vAt - way).rgb);
    all += 2.0 * much;
  }
  color = vec4(sum / all, 1.0);
}`

export const STONE_VERTEX = /* glsl */ `${HEAD}
uniform mat4 uView, uLamp;
uniform float uPot, uLow;
out vec3 vPos;
out vec2 vAt;
void main() {
  vPos = vec3(float(gl_VertexID & 1) * 8.0 - 4.0, uLow * uPot, float(gl_VertexID >> 1) * 6.0 - 3.0);
  vAt = (uLamp * vec4(vPos, 1.0)).xy * 0.5 + 0.5;
  gl_Position = uView * vec4(vPos, 1.0);
}`

export const STONE_FRAGMENT = /* glsl */ `${HEAD}
in vec3 vPos;
in vec2 vAt;
out vec4 color;
${NOISE}
uniform sampler2D uImage;
/** Farbe des Schattens auf dem Stein und auf dem Schnee der Brüstung */
uniform vec3 uShade, uSnowShade;
uniform vec2 uBoardSize, uScreen;
/** Das Schälchen der kleinen Pflanze: Ort und Halbmesser */
uniform vec3 uCup;
/** Wo die Fläche des Steins vorn und hinten endet, in Punkten vom unteren Rand */
uniform vec2 uLedge;
uniform float uPot, uPx, uDeep, uSnow;
/** Wie deutlich sich die Krone auf dem Schnee abzeichnet: Der Schatten weniger Blätter sähe dort aus wie ein Fleck. */
uniform float uCrown;
void main() {
  float y = gl_FragCoord.y / uPx;
  if (y < uLedge.x || y > uLedge.y) discard;
  vec3 s = texture(uImage, vAt).rgb;
  // Im Winter ist nur die Mitte des Steins frei (Bild „schnee-…" der Terrasse). Auf dem Schnee ist der Schatten kühl und zart.
  float x = (gl_FragCoord.x - uScreen.x * 0.5) / uPx;
  float right = 162.0 - 0.36 * y - 34.0 * smoothstep(48.0, 62.0, y);
  float white = step(0.01, uSnow) * max(max(smoothstep(-6.0, 5.0, x - right), smoothstep(-6.0, 5.0, -x - 131.0)), smoothstep(56.0, 63.0, y));
  s.gb *= 1.0 - white * (1.0 - uCrown);
  // Direkt unter dem Brett ist es am dunkelsten, auch dort, wo kein Schatten hinfällt.
  vec2 q = abs(vPos.xz) - uBoardSize * uPot + 0.03 * uPot;
  float d = (length(max(q, 0.0)) + min(max(q.x, q.y), 0.0)) / uPot - 0.03;
  float near = 0.55 * exp(-max(d, 0.0) * 26.0) * fade(0.3, 0.0, d);
  float cup = (length(vPos.xz - uCup.xy) - uCup.z) / uPot;
  if (uCup.z > 0.0) near = max(near, 0.5 * exp(-max(cup, 0.0) * 34.0) * fade(0.2, 0.0, cup) * smoothstep(0.0, 0.01, uCup.z));
  float a = 1.0 - (1.0 - s.r * uDeep) * (1.0 - s.g * uDeep * 0.8) * (1.0 - s.b * uDeep * 0.66) * (1.0 - near);
  a *= smoothstep(uLedge.x, uLedge.x + 9.0, y) * fade(uLedge.y, uLedge.y - 2.5, y);
  a *= 0.94 + 0.12 * soft(gl_FragCoord.xy / uPx * 1.3);
  a *= 1.0 - 0.35 * white;
  color = vec4(mix(uShade, uSnowShade, white) * a, a);
}`

/** Wie weit die waagerechte Fläche in dieser Höhe vom Licht weg ist, je Stelle im Schattenbild: a · x + b · y + c */
export function depthOf(lamp: Float32Array, high: number): Vec {
  const at = (x: number, z: number) => [0, 1, 2].map((r) => (lamp[r] * x + lamp[4 + r] * high + lamp[8 + r] * z + lamp[12 + r]) * 0.5 + 0.5)
  const [o, p, q] = [at(0, 0), at(1, 0), at(0, 1)]
  const [ux, uy, uz, vx, vy, vz] = [p[0] - o[0], p[1] - o[1], p[2] - o[2], q[0] - o[0], q[1] - o[1], q[2] - o[2]]
  const area = ux * vy - uy * vx
  const a = (uz * vy - uy * vz) / area
  const b = (ux * vz - uz * vx) / area
  return [a, b, o[2] - a * o[0] - b * o[1]]
}
