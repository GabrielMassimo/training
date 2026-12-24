// Zeichenprogramm für Schale, Brett, Moos und den Schnee darauf. Die Formen stehen in src/tree/pot.ts.
//
// Mit den Jahren wird die Schale edler (`uNoble`, 0 bis 1): Erst ist es schlichter gebrannter Ton. Dann läuft vom
// Rand her eine matte Glasur herunter, die an den Kanten dünn bleibt und unten in Nasen endet. Zuletzt zieht sich eine
// feine Naht aus Gold durch die Wand, wie bei einer Schale, die einmal gesprungen und wieder geflickt ist.

import { HEAD, LIGHT, NOISE, PRINT, RIM, WORLD } from './glsl.ts'

/** Runde Zellen, wie Moospolster nebeneinander liegen: Richtung von der Mitte (2), Abstand zur Naht, Zufall */
const CELLS = /* glsl */ `
vec2 roll(vec2 p) { ivec2 i = ivec2(p); uint n = stir(uint(i.x) * 0x9e3779b1u + uint(i.y) * 0x27d4eb2fu + 77u); return vec2(n & 0xffffu, n >> 16) / 65535.0; }
vec4 cells(vec2 p) {
  vec2 c = floor(p), off = vec2(0.0);
  float one = 9.0, two = 9.0, id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 at = c + vec2(x, y), r = roll(at);
    vec2 d = p - at - 0.5 - (r - 0.5) * 0.7;
    float far = length(d) / (0.82 + 0.4 * fract(r.x * 7.3 + r.y));
    if (far < one) { two = one; one = far; off = d; id = fract(r.x * 13.7 + r.y * 3.1); } else two = min(two, far);
  }
  return vec4(off, two - one, id);
}
/** Die Moospolster an dieser Stelle der Schale */
vec4 cushions(vec2 p) { return cells(p * 12.5 + (vec2(soft(p * 9.0 + 3.0), soft(p * 9.0 + 17.0)) - 0.5) * 0.9); }
/** Wie weit dieses Polster schon gewachsen ist. Zuerst kommen die am Stamm. */
uniform float uMoss;
float settled(float chance, vec2 p) { return clamp((uMoss * 1.7 - chance * 0.55 - length(p) * 0.9) * 2.4, 0.0, 1.0); }
`

export const VESSEL_VERTEX = /* glsl */ `${HEAD}
layout(location = 0) in vec3 aSpot;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in float aKind;
${WORLD}
${NOISE}
${CELLS}
uniform float uPot, uMelt, uSnow;
/** Wohin es verschoben ist und wie gedreht (Kosinus, Sinus): nur für das Schälchen, das sich nicht mit dem Baum dreht */
uniform vec3 uShift;
uniform vec2 uTurn;
out vec3 vPos;
out vec3 vRest;
out vec3 vNormal;
out float vAlong;
flat out int vKind;
void main() {
  vec3 p = aSpot, n = aNormal;
  vKind = int(aKind + 0.5);
  vAlong = max(aKind - 7.0, 0.0) * 2.5;
  float r = length(p.xz);
  if (vKind == 2) {
    vec4 c = cushions(p.xz);
    p.y += (0.016 * settled(c.w, p.xz) * (1.0 - dot(c.xy, c.xy) * 1.6) - 0.005) * smoothstep(0.05, 0.2, r);
  } else if (vKind == 3) {
    // Rund um den warmen Stamm ist der Schnee getaut.
    float open = smoothstep(uMelt, uMelt + 0.085, r + (soft(p.xz * 13.0 + 9.0) - 0.5) * 0.07);
    p.y -= (1.0 - open) * 0.07 + (1.0 - uSnow) * 0.03;
    n = normalize(n - vec3(p.x, 0.0, p.z) / max(r, 0.001) * open * (1.0 - open) * 5.0);
  } else if (vKind == 4) p.y -= (1.0 - uSnow) * 0.02;
  vRest = p;
  p *= uPot;
  // Die Halme wiegen sich mehr als alles andere.
  if (vKind == 7) p.xz += vec2(sin(uTime * 1.1 + aSpot.x * 30.0), sin(uTime * 0.83 + aSpot.z * 30.0)) * 0.011 * vAlong * vAlong * uWind * uPot;
  vPos = vec3(p.x * uTurn.x + p.z * uTurn.y, p.y, p.z * uTurn.x - p.x * uTurn.y) + uShift;
  n = vec3(n.x * uTurn.x + n.z * uTurn.y, n.y, n.z * uTurn.x - n.x * uTurn.y);
  vNormal = n;
  gl_Position = place(vPos, n, vKind == 2 ? 0.7 : vKind == 7 ? 0.5 : 1.0);
  // Falten im Schnee bekommen keine Linie, nur sein Umriss.
  if (uLine > 0.0 && (vKind == 3 || vKind == 4)) gl_Position.z += (vKind == 3 ? 0.004 : 0.0014) * gl_Position.w;
}`

/**
 * Schale, Brett und Moos haben je ein eigenes Programm. Alle drei in einem zu übersetzen, dauerte am PC zwei Sekunden
 * und hielt die Seite an. Die Linien aller Teile zeichnet das der Schale.
 */
export const vesselFragment = (part: 'CLAY' | 'BOARD' | 'MOSS') => /* glsl */ `${HEAD}#define ${part}
in vec3 vPos;
in vec3 vRest;
in vec3 vNormal;
in float vAlong;
flat in int vKind;
out vec4 color;
${NOISE}
${LIGHT}
${PRINT}
${RIM}
${CELLS}
uniform vec3 uEye;
uniform float uPot;
uniform vec3 uShift;
uniform vec3 uPotTone[3];
uniform vec3 uGlaze[3];
uniform vec3 uGold;
uniform vec3 uBoard[3];
uniform vec3 uMossTone[3];
uniform vec3 uSoil;
/** Das Gras neben dem Baum, von dunkel nach hell. Seine Farbe folgt der Jahreszeit. */
uniform vec3 uGrass[3];
uniform float uLine, uNoble, uMelt;

/** Der Sprung in der Schale als Strecken: von und bis, je quer und vom Rand nach unten. Die letzte ist sein Abzweig. */
const vec4 SEAM[6] = vec4[6](
  vec4(0.05, -0.012, 0.044, 0.026), vec4(0.044, 0.026, 0.012, 0.046), vec4(0.012, 0.046, -0.004, 0.074), vec4(-0.004, 0.074, -0.062, 0.093),
  vec4(-0.062, 0.093, -0.088, 0.139), vec4(0.012, 0.046, -0.026, 0.05)
);
/** Gebrannter Ton und Glasur */
vec3 pottery(vec3 n, vec3 v, float d, float lit) {
  float y = vRest.y;
  // Der Platz ringsum als Punkt auf einem Kreis, so gibt es keine Naht.
  vec2 way = normalize(vRest.xz * vec2(0.66, 1.0));
  float grain = soft3(vRest * 125.0), cloud = soft3(vec3(way * 5.0, y * 16.0));
  float up = clamp((y - 0.02) / 0.13, 0.0, 1.0);
  float tone = d * 0.78 + up * 0.13 + (cloud - 0.5) * 0.12 + (grain - 0.5) * 0.05 - (1.0 - lit) * 0.16;
  vec3 c = mix(uPotTone[0], uPotTone[1], smoothstep(0.34, 0.6, tone));
  c = mix(c, uPotTone[2], smoothstep(0.7, 0.98, tone) * 0.75);
  // Feine helle Sandkörner im Ton
  c = mix(c, uPotTone[2], smoothstep(0.78, 0.9, grain) * 0.28);
  // Je älter, desto tiefer der Ton
  c *= 1.0 - 0.18 * uNoble;

  float w = fwidth(y) + 0.0006, px = fwidth(vRest.x) + w;

  // Die Glasur läuft mit den Jahren vom Rand herunter, unten endet sie in Nasen.
  float run = soft(way * 7.0 + 3.0) * 0.5 + pow(soft(way * 21.0 + 40.0), 2.0) * 0.5;
  float low = mix(0.2, 0.034, smoothstep(0.0, 0.85, uNoble)) - (run - 0.3) * 0.03 * smoothstep(0.0, 0.2, uNoble);
  float glazed = smoothstep(low - w, low + w, y);
  if (glazed > 0.0) {
    float streak = soft3(vec3(way * 34.0, y * 9.0)) - 0.5;
    float g = tone + 0.06 + streak * 0.13;
    vec3 k = mix(uGlaze[0], uGlaze[1], smoothstep(0.4, 0.6, g));
    k = mix(k, uGlaze[2], smoothstep(0.72, 0.92, g));
    // An den Kanten und auf dem Wulst ist sie dünn, dort schaut der Ton durch. Unten sammelt sie sich.
    float thin = max(fade(0.0032, 0.0008, abs(y - 0.1665)), 0.8 * fade(0.0026, 0.0006, abs(y - 0.1135)));
    thin = max(thin, 0.7 * fade(0.0022, 0.0006, abs(y - 0.1488)));
    k = mix(k, c * 1.12, thin * (0.55 + 0.45 * grain));
    k = mix(k, uGlaze[0] * 0.86, fade(0.011, 0.0, y - low) * 0.75);
    // Matter Glanz: ein ruhiger Streifen, wo sich das Licht spiegelt
    float shine = pow(max(dot(n, normalize(uSun + v)), 0.0), 26.0);
    k = mix(k, uGlaze[2] * 1.08, smoothstep(0.35, 0.75, shine) * 0.4 * lit);
    c = mix(c, k, glazed);
  } else {
    float shine = pow(max(dot(n, normalize(uSun + v)), 0.0), 12.0);
    c = mix(c, uPotTone[2], smoothstep(0.45, 0.95, shine) * 0.35 * lit);
  }
  // Unter der Lippe und unter dem Wulst liegt ein schmaler Schatten.
  float dim = max(0.55 * fade(0.012, 0.0, abs(y - 0.1375)), 0.45 * fade(0.0055, 0.0, abs(y - 0.105)));
  c *= 1.0 - dim * 0.55;
  // Zwischen den Füßen und innen am Rand ist es dunkel.
  c *= 1.0 - 0.6 * fade(0.3, -0.5, n.y) * fade(0.032, 0.02, y);

  // Die Naht aus Gold: ein einziger Sprung, vorn vom Rand schräg nach unten. Er kommt spät und als ganze Linie.
  float gold = smoothstep(0.88, 1.0, uNoble);
  if (gold > 0.0 && vRest.z > 0.0 && n.y < 0.98) {
    vec2 at = vec2(vRest.x - 0.21, 0.168 - y);
    at += (vec2(soft(at * 60.0), soft(at * 60.0 + 30.0)) - 0.5) * 0.011;
    float off = 1.0;
    for (int i = 0; i < 6; i++) {
      vec2 way_ = SEAM[i].zw - SEAM[i].xy;
      off = min(off, length(at - SEAM[i].xy - way_ * clamp(dot(at - SEAM[i].xy, way_) / dot(way_, way_), 0.0, 1.0)));
    }
    float thick = (0.0002 + 0.0022 * soft(at * 38.0 + 9.0)) * mix(0.5, 1.0, gold);
    float seam = fade(thick + px * 0.6, thick * 0.8, off) * smoothstep(0.0, 0.5, gold);
    c = mix(c, mix(uGold, c, 0.18) * (0.76 + 0.3 * smoothstep(0.5, 0.9, tone + (grain - 0.5) * 0.35)), seam);
  }
  return c * mix(0.88, 1.0, lit);
}

/** Das Brett: ein Bohlenstück, der Länge nach aus dem Stamm geschnitten. Die Jahresringe gehen auch durch die Kanten. */
vec3 wooden(vec3 n, float d, float lit) {
  vec3 p = vRest;
  float z = p.z + 0.035 + (soft(vec2(p.x * 2.6, 4.0)) - 0.5) * 0.09;
  float core = 0.045 + 0.13 * abs(p.x + 0.17 + z * 0.3) - p.y;
  float ring = sqrt(z * z + core * core) * 44.0 + (soft(p.xz * vec2(7.0, 30.0)) - 0.5) * 0.5;
  float f = fract(ring), w = clamp(fwidth(ring) * 1.2, 0.02, 1.0);
  float late = smoothstep(0.35, 0.86, f) * fade(1.0, 1.0 - w, f) * fade(1.2, 0.5, w);
  float pores = smoothstep(0.7, 0.86, soft(vec2(p.x * 16.0 + p.z * 3.0, p.z * 260.0 + p.y * 300.0)));
  vec3 c = mix(uBoard[1], uBoard[2], 0.55 * soft(vec2(p.x * 3.0, ring * 0.35)) + 0.35 * (dice(vec2(floor(ring), 5.0)) - 0.3));
  c = mix(c, uBoard[0], late * 0.62);
  c = mix(c, uBoard[0], pores * 0.34);
  c *= 0.72 + 0.34 * smoothstep(0.35, 0.95, d);
  // Die gebrochene Kante fängt Licht.
  c = mix(c, uBoard[2] * 1.12, smoothstep(0.35, 0.7, n.y) * fade(0.995, 0.9, n.y) * 0.6);
  if (p.y < -0.0215) c = mix(c, uBoard[0], 0.7);
  float near = length(max(abs(p.xz) - vec2(0.36, 0.2), 0.0));
  float shade = max((1.0 - lit) * 0.6, 0.62 * fade(0.075, 0.0, near) * step(-0.0215, p.y));
  return mix(c, uBoard[0] * 0.58, shade * step(0.5, n.y));
}

/** Ein Korn Erde: Richtung von seiner Mitte (2), Abstand zu ihr, Zufall. So klein genügen vier Nachbarn. */
vec4 grit(vec2 p) {
  vec2 c = floor(p - 0.5);
  vec4 best = vec4(0.0, 0.0, 9.0, 0.0);
  for (int k = 0; k < 4; k++) {
    vec2 at = c + vec2(k & 1, k >> 1), r = roll(at), d = p - at - 0.5 - (r - 0.5) * 0.6;
    float far = length(d) / (0.7 + 0.5 * r.x);
    if (far < best.z) best = vec4(d, far, r.y);
  }
  return best;
}

/** Moos in Polstern, dazwischen die Körner der Erde */
vec3 mossy(vec3 n, float lit) {
  vec2 p = vRest.xz;
  float r = length(p), t = length(p / vec2(0.47, 0.3));
  vec4 c = cushions(p);
  float far = length(c.xy);
  vec2 g = mat2(0.8, 0.6, -0.6, 0.8) * p;
  float dots = soft(g * vec2(120.0, 170.0) + soft(g * 45.0) * 3.0), fine = soft(g * 310.0), wide = soft(p * 21.0 + 60.0);
  float grown = settled(c.w, p);
  float moss = smoothstep(-0.03, 0.03, grown * 0.95 - 0.05 - far + (dots - 0.5) * 0.3 + (wide - 0.5) * 0.2) * smoothstep(uMelt * 0.72, uMelt * 0.72 + 0.012, r + (dots - 0.5) * 0.02);
  vec3 round_ = normalize(n + vec3(c.x, 0.0, c.y) * mix(1.1, 0.95, grown) * smoothstep(0.03, 0.2, r) * smoothstep(0.0, 0.3, c.z + 0.12));
  float d = dot(round_, uSun) * 0.5 + 0.5;
  // Um den Stamm herum und am Rand der Schale liegt es im Schatten.
  float shade = (1.0 - lit) * 0.24 + smoothstep(0.75, 1.0, t) * 0.12 + 0.2 * fade(uMelt + 0.05, uMelt * 0.7, r);
  float tone = d + (dots - 0.5) * 0.24 + (fine - 0.5) * 0.12 + (wide - 0.5) * 0.14 - shade - fade(0.22, 0.0, c.z) * 0.12 * (0.3 + wide);
  vec3 dark = uMossTone[0] * 0.62;
  vec3 m = mix(dark, uMossTone[0], smoothstep(0.52, 0.62, tone));
  m = mix(m, uMossTone[1], smoothstep(0.74, 0.84, tone));
  m = mix(m, uMossTone[2], smoothstep(0.93, 1.03, tone) * 0.8);
  // Kein Polster hat genau den Ton seines Nachbarn.
  m *= mix(vec3(0.93, 0.98, 0.94), vec3(1.07, 1.02, 0.96), fract(c.w * 5.0));
  if (moss < 1.0) {
    vec4 k = grit(p * 84.0 + (dots - 0.5) * 0.5);
    vec3 ball = normalize(n + vec3(k.x, 0.0, k.y) * 1.8);
    float s = dot(ball, uSun) * 0.5 + 0.5 - shade - smoothstep(0.45, 0.95, k.z) * 0.24 + (k.w - 0.5) * 0.24;
    vec3 e = mix(uSoil * 0.62, uSoil, smoothstep(0.42, 0.62, s));
    e = mix(e, uSoil * 1.38, smoothstep(0.76, 0.96, s) * 0.8);
    // Neben dem Moos ist die Erde feucht und dunkel.
    e *= 0.72 + 0.28 * smoothstep(0.0, 0.3, far - grown * 0.95);
    m = mix(e, m, moss);
  }
  return m;
}

/** Frischer Schnee: rund und weich, auf der Seite ohne Sonne kühl */
vec3 snowy(vec3 n, vec3 v, float d, float lit) {
  // Eine ebene Stelle ist fast weiß, schon eine leichte Neigung vom Licht weg wird kühl.
  float tone = d - 0.5 - 0.5 * uSun.y - (1.0 - lit) * 0.13 + (soft3(vRest * 22.0) - 0.5) * 0.05;
  vec3 c = mix(uFrost * 0.86, uFrost, smoothstep(-0.36, -0.16, tone));
  c = mix(c, uSnowTone, smoothstep(-0.17, 0.05, tone));
  // Hier und da glitzert ein Kristall.
  vec2 g = vRest.xz * 170.0;
  float star = step(0.985, dice(floor(g))) * fade(0.5, 0.2, length(fract(g) - 0.5));
  return mix(c, vec3(1.0), star * smoothstep(-0.1, 0.0, tone) * 0.8);
}

/** Die kleine Pflanze neben dem Brett: ein Schälchen mit heller Glasur, Moos und Gras */
vec3 beside(vec3 n, vec3 v, float d, float lit) {
  if (vKind == 7) {
    float tone = 0.32 + 0.62 * vAlong + 0.25 * (d - 0.5) - (1.0 - lit) * 0.2;
    return mix(mix(uGrass[0], uGrass[1], smoothstep(0.25, 0.42, tone)), uGrass[2], smoothstep(0.62, 0.86, tone));
  }
  float rough = soft3(vRest * 150.0);
  if (vKind == 6) {
    float tone = d + (rough - 0.5) * 0.4 - (1.0 - lit) * 0.24;
    vec3 m = mix(uMossTone[0] * 0.7, uMossTone[0], smoothstep(0.5, 0.62, tone));
    m = mix(m, uMossTone[1], smoothstep(0.72, 0.84, tone));
    return mix(m, mix(uFrost, uSnowTone, smoothstep(0.55, 0.9, d)), smoothstep(0.1, 0.5, uSnow) * smoothstep(0.35, 0.6, n.y + (rough - 0.5) * 0.3));
  }
  float y = vRest.y;
  float tone = d * 0.85 + y * 3.0 + (soft3(vRest * vec3(60.0, 30.0, 60.0)) - 0.5) * 0.16 - (1.0 - lit) * 0.2;
  vec3 pale = mix(uGlaze[2], uPaper, 0.35);
  vec3 c = mix(mix(uGlaze[1], uPotTone[2], 0.4), pale, smoothstep(0.4, 0.8, tone));
  c = mix(c, uPotTone[1], max(fade(0.013, 0.009, y + (rough - 0.5) * 0.004), 0.75 * fade(0.0022, 0.0006, abs(y - 0.0525))));
  c = mix(c, uPotTone[2], smoothstep(0.8, 0.9, rough) * 0.35);
  // Im Winter steht es ein wenig eingesunken im Schnee.
  return mix(c, mix(uFrost, uSnowTone, 0.55), step(0.01, uSnow) * fade(0.0165, 0.015, y + (soft(vRest.xz * 60.0) - 0.5) * 0.009));
}

void main() {
  vec3 n = normalize(vNormal), v = normalize(uEye - vPos);
  float edge = lightEdge(n) * (vKind == 2 ? 0.25 : vRest.y < -0.0215 ? 0.0 : 1.0);
  if (uLine > 0.0) {
    // Nur der Umriss zum Licht hin leuchtet, nicht jede Rille auf der anderen Seite.
    edge *= smoothstep(-0.05, 0.25, dot(vPos.xz - uShift.xz, uRim.xz) / uPot);
    vec3 line = vKind == 3 || vKind == 4 ? mix(uInk, uFrost, 0.55) : vKind == 7 ? mix(uInk, uGrass[0], 0.6) : vKind == 5 && uSnow > 0.0 && vRest.y < 0.012 ? uFrost : uInk;
    color = vec4(mix(line, uRimTone, edge), 1.0);
    return;
  }
  float lit = sunlight(vPos + n * 0.012, vKind == 1 ? 0.012 : 0.008);
  float d = dot(n, uSun) * 0.5 + 0.5;
#if defined CLAY
  vec3 c = pottery(n, v, d, lit);
#elif defined BOARD
  vec3 c = vKind == 1 ? wooden(n, d, lit) : beside(n, v, d, lit);
#else
  vec3 c = vKind == 2 ? mossy(n, lit) : snowy(n, v, d, lit);
#endif
  c = mix(c, uRimTone, edge * smoothstep(0.5, 0.78, 1.0 - abs(dot(n, v))) * 0.75);
  color = vec4(printed(c, 0.05), 1.0);
}`
