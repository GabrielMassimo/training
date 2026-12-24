// Die Blüten: eine je Training mit einem neuen Bestwert. Hier steht, wo sie sitzen und wie sie gezeichnet werden.
//
// Jede hat ihren festen Platz an einer Blattwolke: auf welcher, wie weit außen und nach welcher Seite. Wächst die
// Wolke, rückt sie mit ihr nach außen, wie an jungen Zweigen üblich. Oft stehen zwei oder drei beisammen. Die
// nächsten sind schon als Knospen zu sehen: Die vorderste ist halb offen und wird die Blüte zum nächsten Bestwert.

import { clamp01 } from '../body/math.ts'
import { HEAD, NOISE, PRINT, RIM, WORLD } from './glsl.ts'
import { dice, LIMBS, MOST_BLOSSOMS } from './plan.ts'

export interface BlossomSpot {
  /** An welchem Ast sie sitzt (Platz in LIMBS) */
  limb: number
  /** Wie weit außen auf seiner Wolke, 0 bis 1 */
  far: number
  /** Nach welcher Seite von der Mitte der Wolke aus, in Grad (90 = nach vorn) */
  turn: number
  /** Die wievielte ihrer Gruppe, ab 0, und in welcher Richtung sie neben der ersten steht */
  mate: number
  beside: number
}

/** So viele Knospen kommen höchstens nach der letzten Blüte. */
export const budsAfter = (blooms: number) => Math.ceil(1.2 + 0.24 * blooms)

const part = (x: number) => x - Math.floor(x)

/**
 * Verteilt die Blüten auf die Wolken: Eine neue Gruppe bekommt der Ast, dem im Verhältnis zu seiner Größe am meisten
 * fehlt. Es kommen nur Äste dran, die es bis dahin sicher gibt: Jede Blüte braucht ein Training, jedes Training bringt
 * mindestens einen Trieb, und das erste hat noch keinen Bestwert. Auf der Wolke liegen die Gruppen gleichmäßig, vorn
 * etwas dichter als hinten.
 */
export const BLOSSOMS: BlossomSpot[] = (() => {
  const list: BlossomSpot[] = []
  const have = LIMBS.map(() => 0)
  const groups = LIMBS.map(() => 0)
  while (list.length < MOST_BLOSSOMS * 1.3) {
    const i = list.length
    let limb = 0
    let most = -1
    // Die erste öffnet sich an der Spitze.
    LIMBS.forEach((l, k) => {
      if ((i === 0 && k > 0) || l.birth > 2 + i) return
      const hidden = Math.sin((l.turn * Math.PI) / 180) < -0.5 ? 0.55 : 1
      const need = (l.share * hidden) / (have[k] + 0.6)
      if (need > most) {
        most = need
        limb = k
      }
    })
    const g = groups[limb]++
    // Die ersten stehen einzeln, jede an ihrem Zweig.
    const size = i < 6 ? 1 : 1 + Math.floor(dice(i, 71) * 2.6)
    const side = 2 * part(g * 0.7549 + dice(limb, 73)) - 1
    const spot = { limb, far: Math.sqrt(0.06 + 0.9 * part(g * 0.618 + 0.45 + dice(limb, 72) * 0.4)), turn: 90 + Math.sign(side) * Math.abs(side) ** 1.4 * 180 }
    for (let mate = 0; mate < size; mate++) list.push({ ...spot, mate, beside: dice(i, 74) * 6.28 + mate * 2.2 })
    have[limb] += size
  }
  return list
})()

/** Wie weit eine Blüte offen ist, 0 = Knospe, 1 = ganz. `rank` = die wievielte vor (über 0) oder nach der letzten sie ist */
export const openOf = (rank: number, blooms: number) => (rank > 0 ? 0.46 + 0.54 * Math.min(1, rank) : 0.46 * Math.exp(rank * 0.9) * Math.min(1, blooms))
/** Wie groß sie ist, 0 bis 1. Die letzten Knospen sind noch kaum zu sehen. */
export const swellOf = (rank: number, blooms: number) => (rank > 0 ? 1 : clamp01(1 + rank / (1.2 + 0.24 * blooms)) ** 0.6 * 0.9)

export const BLOOM_VERTEX = /* glsl */ `${HEAD}
/** Winkel des Blütenblatts, quer, längs, wie weit über der Blüte */
layout(location = 0) in vec4 aPetal;
layout(location = 1) in vec4 iFrom;
layout(location = 2) in vec4 iSpot;
layout(location = 3) in vec4 iFace;
/** Wie weit sie jetzt offen ist und vor dem Wachsen */
layout(location = 4) in vec4 iOpen;
${WORLD}
${RIM}
out vec4 vPetal;
out float vEdge;
flat out vec2 vRand;
void main() {
  float open = mix(iOpen.y, iOpen.x, uBlooms);
  vec4 spot = mix(iFrom, iSpot, uGrown);
  // Geht sie gerade auf, ist sie etwas größer. Im alten Baum fände man sie sonst nicht.
  float size = spot.w * (1.0 + 1.6 * uShine * uDense * smoothstep(0.1, 0.4, iOpen.x - iOpen.y) * uBlooms);
  // Jede Blüte dreht sich ein Stück zum Betrachter, von der Seite sähe man sie sonst nur als Strich.
  // Eine Knospe steht aufrecht auf ihrem Stiel.
  vec3 face = normalize(normalize(normalize(iFace.xyz) + vec3(0.0, 1.6 * fade(0.8, 0.3, open), 0.0)) + normalize(uEye - spot.xyz) * 1.05 * smoothstep(0.2, 0.8, open));
  vec3 side = normalize(cross(abs(face.y) > 0.9 ? vec3(1, 0, 0) : vec3(0, 1, 0), face)), up = cross(face, side);
  // In der Knospe schließen die Blütenblätter bis zur Spitze aneinander.
  float angle = aPetal.x + aPetal.y / max(aPetal.z, 0.12) * (1.0 + 1.9 * aPetal.z * fade(0.5, 0.2, open));
  float a = angle + iFace.w * 3.1;
  float r = length(aPetal.yz);
  vec3 out_ = side * cos(a) + up * sin(a);
  // Erst eine Knospe, in der sich die Blütenblätter oben berühren, dann eine Schale, dann liegen sie fast flach.
  float wide = smoothstep(0.12, 0.95, open), lift = mix(1.15, 0.36, smoothstep(0.45, 1.0, open)) - 0.1 * iFace.w;
  vec2 bud = vec2(0.36 * sin(min(r, 1.0) * 2.8), r * 0.98);
  // Außen biegt sich jedes Blütenblatt wieder ein wenig zurück.
  vec2 flower = vec2(cos(lift), sin(lift) * (1.0 - 0.35 * r) + aPetal.w) * r;
  vec2 shape = mix(bud, flower, wide);
  vec3 p = alive(spot.xyz) + (out_ * shape.x + face * shape.y) * size;
  vPetal = vec4(aPetal.yzw, angle);
  vRand = vec2(iFace.w, open);
  vEdge = lightEdge(out_);
  gl_Position = size < 0.0002 ? vec4(2.0, 2.0, 2.0, 1.0) : place(p, out_ * r + face * 0.001, mix(0.75, 0.5, uDense));
}`

export const BLOOM_FRAGMENT = /* glsl */ `${HEAD}
in vec4 vPetal;
in float vEdge;
flat in vec2 vRand;
out vec4 color;
${NOISE}
${PRINT}
uniform vec3 uBloom, uBloomDeep, uBloomCore, uStem, uRimTone;
/** uVeins: 1 = groß genug für Adern und Staubfäden, 0 = im alten Baum nur noch helle Tupfen */
uniform float uLine, uVeins;
void main() {
  float r = vPetal.y, x = vPetal.x, open = vRand.y;
  float shut = fade(0.5, 0.15, open);
  // Ganz unten sitzt die Knospe in ihrem Kelch.
  float cup = shut * fade(0.4 + 0.07 * cos(vPetal.w * 5.0), 0.3, r);
  if (uLine > 0.0) { color = vec4(mix(mix(uBloom * 0.84, uBloomDeep * 0.84, 0.35 + 0.65 * uVeins), uStem * 0.6, cup), 1.0); color.rgb = mix(color.rgb, uRimTone, vEdge * 0.8); return; }
  float wide = 0.62 * sqrt(max(r, 0.0)) * sqrt(max(1.06 - r, 0.0)) + 0.02;
  float across = abs(x) / wide;
  // Außen fast weiß, zur Mitte hin rosa, mit feinen Adern
  vec3 pale = mix(uBloom, uBloom.r * vec3(1.0, 0.985, 0.95), 0.75);
  vec3 c = mix(uBloom, pale, (0.25 + 0.45 * smoothstep(0.35, 0.95, r)) * (1.0 - 0.7 * shut));
  c = mix(c, uBloomDeep, fade(0.5, 0.05, r) * 0.62 * (1.0 - shut) + 0.3 * shut * fade(1.0, 0.3, r));
  if (uVeins > 0.0) {
    float v = abs(fract(across * 2.2 + 0.5) - 0.5);
    float w = fwidth(across) * 2.2;
    c = mix(c, uBloomDeep, fade(0.06 + w, 0.04, v) * smoothstep(0.2, 0.35, r) * fade(0.85, 0.5, r) * 0.22 * uVeins);
  }
  // Zwischen zwei Blütenblättern liegt eine feine Linie und daneben ein Hauch Schatten.
  float w = fwidth(x) * 1.1;
  c = mix(c, uBloomDeep, smoothstep(0.72, 1.0, across) * 0.22 * step(x, 0.0));
  c = mix(c, uBloomDeep * 0.86, smoothstep(wide - w * 1.6, wide - w * 0.4, abs(x)) * (0.3 + 0.4 * uVeins));
  if (open > 0.4) {
    if (uVeins > 0.0) {
      // Staubfäden mit hellen Köpfen, verschieden lang
      float s = vPetal.w * 2.8648;
      float k = floor(s), off = abs(fract(s) - 0.5) * r * 0.349;
      float long_ = 0.34 + 0.16 * fract(sin(mod(k, 18.0) * 12.9 + 1.0) * 43.7);
      float fine = fwidth(r);
      float thread = fade(0.008 + fine, 0.004, off) * fade(long_, long_ - 0.02, r) * smoothstep(0.1, 0.16, r);
      c = mix(c, mix(uBloomCore, pale, 0.4), thread * 0.8 * uVeins);
      float head = length(vec2(off, r - long_));
      c = mix(c, uBloomDeep * 0.8, fade(0.036 + fine, 0.03, head) * 0.6 * uVeins);
      c = mix(c, uBloomCore, fade(0.026 + fine * 0.5, 0.018, head) * uVeins);
    }
    if (vPetal.z > 0.0) c = mix(uBloomCore, uBloomDeep, smoothstep(0.1, 0.2, r) * 0.55);
  }
  c = mix(c, mix(uStem, uBloomDeep, 0.3), cup);
  color = vec4(printed(c, 0.06), 1.0);
}`

/** Fünf Blütenblätter und die Mitte. Je Punkt: Winkel, quer, längs, wie weit über der Blüte */
export function bloomMesh(plain: boolean) {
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
  const high = plain ? 0.24 : 0.17
  points.push(0, 0, 0.001, 0.14)
  for (let k = 0; k < 10; k++) points.push((k / 10) * 2 * Math.PI, 0, high, 0.1)
  for (let k = 0; k < 10; k++) index.push(middle, middle + 1 + k, middle + 1 + ((k + 1) % 10))
  return { points: new Float32Array(points), index: new Uint16Array(index) }
}
