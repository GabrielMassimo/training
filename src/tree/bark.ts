// Zeichnet das Holz des Baums wie einen Holzschnitt: Rinde aus Strichen, die der Faser folgen, an- und
// abschwellen und im Schatten zu Flächen zusammenlaufen. Dazu das ausgebleichte tote Holz.
//
// Die Striche haben keine feste Zahl. Wird der Stamm dicker, schieben sich zwischen zwei Striche ganz
// allmählich neue, wird er dünner, laufen sie aus. So sind sie bei jeder Größe gleich fein, und nichts springt.

import { HEAD, LIGHT, NOISE, PRINT, RIM, WORLD } from './glsl.ts'

export const WOOD_VERTEX = /* glsl */ `${HEAD}
layout(location = 0) in vec3 aFrom;
layout(location = 1) in vec3 aSpot;
layout(location = 2) in vec4 aNormal;
layout(location = 3) in vec4 aSkin;
layout(location = 4) in vec4 aLook;
${WORLD}
/** Bildpunkte (CSS) je Einheit */
uniform float uScale;
out vec3 vPos;
out vec3 vNormal;
out vec3 vSkin;
out vec3 vLook;
out float vFine;
void main() {
  vec3 n = normalize(aNormal.xyz);
  // Ein neuer Ast streckt sich mit dem Baum, der Stiel einer neuen Blüte erst mit ihr.
  float g = aNormal.w > 0.75 ? smoothstep(0.0, 0.3, uBlooms) : uGrown;
  vPos = alive(mix(aFrom, aSpot, g));
  vNormal = n;
  vSkin = aSkin.xyz;
  vLook = aLook.xyz;
  // Wie oft sich die Zahl der Striche verdoppelt hat: Zwischen zweien sollen etwa drei Punkte liegen.
  vFine = max(0.0, log2(aSkin.y * 6.283 * uScale / (3.1 * 5.0)));
  // Feine Zweige bekommen eine feine Linie, was noch keine Dicke hat, gar keine.
  float line = mix(0.36, 1.0, smoothstep(0.0012, 0.02, aSkin.y)) * smoothstep(0.0, 0.0004, aSkin.y);
  gl_Position = place(vPos, n, aNormal.w > 0.25 ? line * smoothstep(0.02, 0.3, g) : line);
}`

export const WOOD_FRAGMENT = /* glsl */ `${HEAD}
in vec3 vPos;
in vec3 vNormal;
in vec3 vSkin;
in vec3 vLook;
in float vFine;
out vec4 color;
${NOISE}
${LIGHT}
${PRINT}
${RIM}
uniform vec3 uEye;
uniform vec3 uBark[3];
uniform vec3 uDead[2];
uniform vec3 uStem;
uniform float uLine, uYouth, uFoot;
/** Weiches Rauschen auf dem Mantel, ringsum ohne Naht (x von 0 bis 1) */
float mantle(float x, float y, float times, float seed) {
  float a = x * times, i = floor(a), j = floor(y);
  vec2 f = vec2(a - i, y - j);
  f = f * f * (3.0 - 2.0 * f);
  float p = mod(i, times) + seed, q = mod(i + 1.0, times) + seed;
  return mix(mix(dice(vec2(p, j)), dice(vec2(q, j)), f.x), mix(dice(vec2(p, j + 1.0)), dice(vec2(q, j + 1.0)), f.x), f.y);
}
/** Ein Strich an dieser Stelle: wie schwach er ist und wie schnell er zur Seite hin ausläuft */
vec2 stroke(float line, float many, float along, float part, float extra) {
  float id = mod(line, many) / many * 997.0;
  float swell = soft(vec2(id * 3.0, along * 17.0 + id * 1.7));
  // Ein paar Striche sind tiefer als die anderen.
  swell += (dice(vec2(id * 7.0, 3.0)) - 0.42) * 0.42 + extra;
  // Jeder zweite Strich ist neu und wächst erst.
  float late = mod(line, 2.0) > 0.5 ? 1.0 - part : 0.0;
  return vec2((0.62 - swell) * 1.7 + late * 1.2, 1.0 + 2.0 * late);
}
/** Wie viel eines Bildpunkts (w breit) der Strich bedeckt. So reißen auch haarfeine Striche nicht in Punkte. */
float inked(vec2 s, float off, float w, float limit) {
  float h = clamp((limit - s.x) / s.y, 0.0, 4.0);
  return max(0.0, min(off + 0.5 * w, h) - max(off - 0.5 * w, -h)) / w;
}
void main() {
  vec3 n = normalize(vNormal);
  // Dicht über der Erde liegt der Stamm im Schatten seiner Schale.
  float edge = lightEdge(n) * smoothstep(-0.005, 0.03, vPos.y - uFoot);
  if (uLine > 0.0) { color = vec4(mix(uInk, uRimTone, edge), 1.0); return; }
  float along = vSkin.x, thick = vSkin.y, around = vSkin.z;
  float lit = sunlight(vPos + n * 0.008, 0.006);
  float deep = vLook.z;
  float tone = (dot(n, uSun) * 0.5 + 0.5) * 0.95 - (1.0 - lit) * 0.24 - deep * 0.16;
  float big = smoothstep(0.012, 0.045, thick);
  float dead = (vLook.x - 0.5) * 2.0, hollow = (vLook.y - 0.5) * 2.0;

  // Die Striche: Ihre Lage ringsum ist fest, nur ihre Zahl hängt davon ab, wie groß man den Stamm sieht.
  float wander = mantle(around, along * 11.0, 9.0, 60.0) - 0.5 + (mantle(around, along * 29.0, 23.0, 90.0) - 0.5) * 0.45;
  float where = around + wander * 0.062;
  float level = floor(vFine), part = vFine - level;
  float many = 5.0 * exp2(level + 1.0);
  float at = where * many, line = floor(at + 0.5);
  float off = (at - line) * 2.0, extra = 0.06 * smoothstep(0.05, 0.12, thick);
  float w = fwidth(where) * many * 2.0;
  // Der nächste Strich und sein Nachbar: So laufen zwei breite ohne Kante ineinander.
  vec2 one = stroke(line, many, along, part, extra), two = stroke(line + (off < 0.0 ? -1.0 : 1.0), many, along, part, extra);
  float a = abs(off), b = 2.0 - a;
  float cuts = min(one.x + a * one.y, two.x + b * two.y);
  w = clamp(w * 1.15, 0.02, 1.8);

  // Dunkle Flächen entstehen, wo die Striche ineinanderlaufen, helle, wo zwischen ihnen Platz bleibt.
  float limit = (0.40 - tone) * 5.2 / max(big, 0.12) + 0.29;
  float dark = min(1.0, inked(one, a, w, limit) + inked(two, b, w, limit));
  float light = smoothstep(0.62, 0.7, tone + (min(cuts, 1.4) - 0.7) * 0.12 * big);
  vec3 c = mix(uBark[1], uBark[2], light);
  c = mix(c, uBark[0], dark);
  // Die tiefsten Risse. Alte, dicke Rinde springt zwischen ihnen auch quer und bildet Platten.
  float crack = min(1.0, inked(one, a, w, 0.26) + inked(two, b, w, 0.26)) * big;
  float row = at * 0.5, cell = floor(row), inCell = row - cell - 0.5;
  float cellId = mod(cell, many * 0.5) / many * 1994.0;
  float slab = along * 34.0 + dice(vec2(cellId, 11.0)) * 9.0 + inCell * (dice(vec2(cellId, 12.0)) - 0.5) * 1.5;
  float gap = abs(fract(slab) - 0.5), wg = fwidth(along) * 34.0;
  float across = step(0.63, dice(vec2(cellId, floor(slab) + 20.0))) * fade(0.035 + wg, 0.035 - wg * 0.4, gap) * fade(0.5, 0.42, abs(inCell));
  crack = max(crack, across * 0.8 * smoothstep(0.05, 0.1, thick) * smoothstep(0.03, 0.08, along) * smoothstep(0.0, 0.25, part) * fade(1.0, 0.75, part) * fade(0.5, 0.25, wg));
  c = mix(c, uInk, crack * 0.8);

  // Junge Triebe sind grün und verholzen von unten her.
  float green = uYouth * fade(0.016, 0.004, thick);
  c = mix(c, mix(mix(uStem, uPaper, 0.18 * light), uStem * 0.72, dark), green);

  // Totes Holz
  float we = fwidth(dead) + 0.004;
  if (vLook.x > 0.3) {
    float edge = dead + (soft(vec2(around * 90.0, along * 26.0)) - 0.5) * 0.22;
    float bare = smoothstep(-we, we, edge);
    float grain = min(1.0, inked(one, a, w, 0.46) + inked(two, b, w, 0.46));
    vec3 d = mix(uDead[0], uDead[1], smoothstep(0.42, 0.5, tone + (min(cuts, 1.4) - 0.7) * 0.1));
    d = mix(d, uDead[0] * 0.78, grain * 0.7);
    float lip = fade(0.09, 0.0, edge) * bare;
    d = mix(d, uBark[0], lip * 0.55);
    float hole = smoothstep(-0.04, 0.04, hollow + (soft(vec2(around * 60.0, along * 60.0)) - 0.5) * 0.3);
    d = mix(d, uInk * 0.7, hole);
    c = mix(c, d, bare);
  }
  // Unten am Stamm wird der Ton dunkler, weich verlaufend
  c = mix(c, uBark[0], 0.22 * fade(0.06, 0.0, vPos.y - uFoot) * big);
  if (uSnow > 0.01) {
    float cover = smoothstep(1.05, 1.1, n.y + soft3(vPos * vec3(30.0, 20.0, 30.0)) * 0.42 * uSnow) * smoothstep(0.004, 0.009, thick);
    c = mix(c, uSnowTone, cover);
  }
  c = mix(c, uRimTone, edge * smoothstep(0.5, 0.75, 1.0 - abs(dot(n, normalize(uEye - vPos)))) * 0.7);
  color = vec4(printed(c, 0.12), 1.0);
}`
