// Gemeinsame Bausteine für die Zeichenprogramme des Baums

export const NOISE = /* glsl */ `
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
export const WORLD = /* glsl */ `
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

export const LIGHT = /* glsl */ `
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

/** Morgens und nachts steht das Licht hinter dem Baum: Was sich ihm zuwendet, bekommt eine feine helle Kante. */
export const RIM = /* glsl */ `
/** Aus welcher Richtung (3) und wie sehr */
uniform vec4 uRim;
uniform vec3 uRimTone;
float lightEdge(vec3 n) { return smoothstep(0.3, 0.75, dot(n, uRim.xyz)) * uRim.w; }
`

/** Flache Töne mit einer schmalen, weichen Kante dazwischen, dazu das Korn des Papiers */
export const PRINT = /* glsl */ `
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

export const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
/** Läuft von einem Wert bis zu einem kleineren aus. smoothstep selbst darf man nicht verkehrt herum benutzen. */
float fade(float from, float to, float x) { return 1.0 - smoothstep(to, from, x); }
`
