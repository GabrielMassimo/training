import type { Daytime } from './breathing'

/**
 * Macht das Studiofoto der Startseite lebendig, gezeichnet mit WebGL 2, ohne Zusatzbibliothek: Die Zweige des
 * Olivenbaums wiegen sich, das Laub draußen flirrt, die Sonnenflecken wandern ein wenig, und in den
 * Lichtbahnen schwebt Staub. Alles andere bleibt Punkt für Punkt das Foto.
 *
 * Wo sich etwas bewegen darf, steht in der Maske (scripts/make-studio.mjs). Ohne Bewegung kommt genau das Foto
 * heraus, deshalb lässt sich das Bild unbemerkt über das <img> legen.
 */

/** Kantenlänge der Fotos in Bildpunkten. Alle Maße unten zählen in Bildpunkten des Fotos. */
const PHOTO = 1254
/** Ausschnitt mit dem Olivenbaum: links oben und Größe */
const TREE = [0, 112, 448, 512] as const
/** Welcher Teil des Fotos zu sehen ist, wenn das Feld nicht quadratisch ist. Wie `object-position` im CSS. */
const FOCUS = [0.5, 0.52] as const

/** So viele Bilder je Sekunde reichen für diese langsamen Bewegungen. */
const FPS = 30
/** Bildpunkte je CSS-Pixel. Kommt das Gerät nicht mit, werden es weniger, aber nie so wenige, dass es unscharf wirkt. */
const RATIOS = [3, 2.2, 1.6]
/** Mehr Bildpunkte, als das Foto hat, bringen nichts. */
const FINEST = 1.12

/** So viele Staubkörner gibt es. Zu sehen sind immer nur die wenigen, die gerade im Licht schweben. */
const MOTES = 54

/**
 * Was die Tageszeit ändert.
 *   sun      wie viel vom Sonnenlicht des Originalfotos in den Flecken steckt, gemessen am übrigen Licht (0 = keine Flecken)
 *   leaves   wie stark das Laub draußen flirrt, in Bildpunkten
 *   flicker  wie stark es dabei heller und dunkler wird
 *   mist     wie stark der Dunst vor dem Fenster zieht
 *   dust     wie deutlich der Staub ist
 */
const LIGHT: Record<Daytime, { sun: number; leaves: number; flicker: number; mist: number; dust: number }> = {
  dawn: { sun: 0.45, leaves: 0.9, flicker: 0.03, mist: 0.1, dust: 0.62 },
  day: { sun: 1, leaves: 2.1, flicker: 0.13, mist: 0, dust: 0.8 },
  night: { sun: 0, leaves: 0.8, flicker: 0.05, mist: 0, dust: 0.36 },
}
/** Um so viele Sekunden folgen die Spitzen der Zweige dem Luftzug später als der Ansatz am Stamm. */
const LATE = 0.9

const VERTEX = `#version 300 es
precision highp float;
out vec2 vAt;
void main() {
  // Ein Dreieck, das das ganze Feld bedeckt. vAt zählt von links oben.
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vAt = vec2(p.x, 1.0 - p.y);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`

/** Gemeinsam: Zufall aus einer kleinen Kachel und die vier Teile der Maske (Maße in scripts/make-studio.mjs) */
const COMMON = `
uniform sampler2D uMask;
uniform sampler2D uNoise;

const vec4 TREE = vec4(${TREE.map((v) => v.toFixed(1)).join(', ')});
const vec2 SHEET = vec2(1280.0, 992.0);

/** Weiche, unregelmäßige Schwankung zwischen -1 und 1 */
float drift(vec2 p) {
  vec2 cell = floor(p);
  vec2 f = p - cell;
  f = f * f * (3.0 - 2.0 * f);
  return textureLod(uNoise, (cell + f + 0.5) / 64.0, 0.0).r * 2.0 - 1.0;
}
float cut(vec2 p, vec2 start, vec2 size) {
  return textureLod(uMask, (start + clamp(p, vec2(1.0), size - 1.0)) / SHEET, 0.0).r;
}
float glassAt(vec2 p) {
  return p.x > 508.0 || p.y > 930.0 ? 0.0 : cut(p, vec2(0.0), vec2(512.0, 936.0));
}
float leafAt(vec2 p) {
  vec2 q = p - TREE.xy;
  if (q.x > TREE.z - 2.0 || q.y < 1.0 || q.y > TREE.w - 2.0) return 0.0;
  // Ganz schwache Werte sind nur Reste vom Verkleinern der Datei.
  return max(0.0, cut(q, vec2(512.0, 0.0), TREE.zw) - 0.05) / 0.95;
}
float roamAt(vec2 p) {
  return p.y < 294.0 ? 0.0 : cut((p - vec2(0.0, 294.0)) / 4.0, vec2(960.0, 0.0), vec2(314.0, 240.0));
}
/** Wie viel heller die Sonne diese Stelle macht, 0 bis 1, im Logarithmus */
float sunAt(vec2 p) {
  return p.y < 294.0 ? 0.0 : cut((p - vec2(0.0, 294.0)) / 2.0, vec2(512.0, 512.0), vec2(627.0, 480.0));
}
`

/**
 * Einmal am Anfang: Was sieht man hinter den Blättern? Hinter den Rahmen läuft die Farbe senkrecht weiter,
 * hinter den Scheiben mischt sie sich aus dem Laub ringsum.
 */
const BEHIND = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uPhoto;
${COMMON}
in vec2 vAt;
out vec4 color;
void main() {
  // Dieses Blatt wird auf dem Kopf stehend beschrieben, damit es danach wie die Fotos von oben zählt.
  vec2 p = TREE.xy + vec2(vAt.x, 1.0 - vAt.y) * TREE.zw;
  vec3 own = texelFetch(uPhoto, ivec2(p), 0).rgb;
  float leaf = leafAt(p);
  if (leaf <= 0.0) { color = vec4(own, 1.0); return; }
  // Zwei Mischungen: eine nur aus Rahmen, eine nur aus Scheibe. An der Kante gilt von beiden etwas.
  vec4 frame = vec4(0.0);
  vec4 pane = vec4(0.0);
  for (int k = 1; k < 80; k++) {
    float n = float(k);
    vec2 up = vec2(0.0, (mod(n, 2.0) < 0.5 ? n : -n) * 0.7);
    float free = 1.0 - leafAt(p + up);
    float w = free * free * free * free * exp(-dot(up, up) / 420.0) * (1.0 - smoothstep(0.0, 0.35, glassAt(p + up)));
    frame += w * vec4(texelFetch(uPhoto, ivec2(p + up), 0).rgb, 1.0);
    vec2 to = vec2(cos(n * 2.39996), sin(n * 2.39996)) * sqrt(n) * 2.2;
    if (p.x + to.x < 0.0) continue;
    free = 1.0 - leafAt(p + to);
    w = free * free * free * free * exp(-dot(to, to) / 130.0) * smoothstep(0.65, 1.0, glassAt(p + to));
    pane += w * vec4(texelFetch(uPhoto, ivec2(p + to), 0).rgb, 1.0);
  }
  vec3 dark = frame.a > 0.001 ? frame.rgb / frame.a : own;
  vec3 bright = pane.a > 0.001 ? pane.rgb / pane.a : own;
  vec3 found = mix(dark, bright, glassAt(p));
  color = vec4(mix(own, found, smoothstep(0.0, 0.22, leaf)), 1.0);
}`

const PICTURE = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uPhoto;
uniform sampler2D uBehind;
${COMMON}
uniform vec2 uFrom;
uniform vec2 uSpan;
/** Welche verkleinerte Fassung des Fotos passt. Unter 0: Es wird vergrößert, eine genauere Mischung hält es scharf. */
uniform float uLevel;
uniform float uTime;
/** Der Luftzug: wie weit die Zweige sich gerade neigen, dazu zwei langsamere Schwankungen und die Neigung kurz zuvor */
uniform vec4 uWind;
uniform float uSun;
uniform float uLeaves;
uniform float uFlicker;
uniform float uMist;
in vec2 vAt;
out vec4 color;

vec3 cubic(sampler2D tex, vec2 p, vec2 size) {
  vec2 mid = floor(p - 0.5) + 0.5;
  vec2 f = p - mid;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 a = (mid - 1.0) / size;
  vec2 b = (mid + w2 / w12) / size;
  vec2 c = (mid + 2.0) / size;
  vec3 sum = textureLod(tex, vec2(b.x, a.y), 0.0).rgb * w12.x * w0.y
    + textureLod(tex, vec2(a.x, b.y), 0.0).rgb * w0.x * w12.y
    + textureLod(tex, b, 0.0).rgb * w12.x * w12.y
    + textureLod(tex, vec2(c.x, b.y), 0.0).rgb * w3.x * w12.y
    + textureLod(tex, vec2(b.x, c.y), 0.0).rgb * w12.x * w3.y;
  float all = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  return clamp(sum / all, 0.0, 1.0);
}
vec3 photoAt(vec2 p) {
  return uLevel < 0.0 ? cubic(uPhoto, p, vec2(${PHOTO}.0)) : textureLod(uPhoto, p / ${PHOTO}.0, uLevel).rgb;
}
/** Das Foto ohne die Blätter davor, nur im Ausschnitt mit dem Baum */
vec3 behindAt(vec2 p) {
  vec2 q = p - TREE.xy;
  return uLevel < 0.0 ? cubic(uBehind, q, TREE.zw) : textureLod(uBehind, q / TREE.zw, uLevel).rgb;
}

/** So weit ist das Blatt an dieser Stelle gerade ausgewichen: unten am Stamm gar nicht, an den Spitzen am meisten. */
vec2 swayAt(vec2 p) {
  vec2 r = p - vec2(12.0, 624.0);
  float far = length(r);
  float free = smoothstep(60.0, 480.0, far);
  // Der Luftzug läuft durch den Baum: Die Spitzen folgen später, und jeder Zweig hat seinen eigenen Takt.
  float late = clamp(1.15 * free - 0.1 + 0.45 * drift(p / 88.0 + vec2(5.0, 19.0)), 0.0, 1.0);
  float bend = mix(uWind.x, uWind.w, late) * 0.0135 * free;
  vec2 d = vec2(-r.y, r.x) * bend;
  // Jeder Zweig für sich, dann jedes Blatt für sich
  d += free * 2.3 * vec2(drift(p / 105.0 + uTime * vec2(0.21, 0.09)), drift(p / 95.0 + vec2(23.0, 7.0) - uTime * vec2(0.13, 0.2)));
  d += (0.3 + free) * 0.8 * vec2(drift(p / 30.0 + uTime * vec2(0.6, 0.23)), drift(p / 30.0 + vec2(41.0, 11.0) - uTime * vec2(0.31, 0.62)));
  // Am linken Bildrand geht der Baum weiter, dort darf keine Lücke entstehen.
  d.x *= smoothstep(0.0, 46.0, p.x);
  return d;
}

void main() {
  vec2 p = uFrom + vAt * uSpan;
  bool nearTree = p.x < TREE.z - 4.0 && p.y > TREE.y + 4.0 && p.y < TREE.y + TREE.w - 4.0;

  // Hinter den Blättern: Fenster und Laub draußen
  vec3 under;
  float glass = glassAt(p);
  if (glass > 0.0) {
    vec2 e = uLeaves * vec2(
      drift(p / 46.0 + uTime * vec2(0.31, 0.12)) + 0.5 * drift(p / 17.0 - uTime * vec2(0.2, 0.7)),
      0.7 * drift(p / 40.0 + vec2(9.0, 31.0) - uTime * vec2(0.17, 0.27)));
    // Rahmen und Streben bleiben stehen: Verschoben wird nur, wo auch das Ziel Scheibe ist.
    float still = min(glass, min(glassAt(p + e * 1.6), glassAt(p - e * 0.8)));
    vec2 q = p + e * smoothstep(0.6, 1.0, still);
    under = nearTree ? behindAt(q) : photoAt(q);
    float beat = drift(p / 26.0 + uTime * vec2(0.45, 0.8)) * 0.6 + drift(p / 70.0 - uTime * vec2(0.16, 0.05)) * 0.4;
    float mist = drift(p / vec2(210.0, 74.0) - uTime * vec2(0.045, 0.004)) * 0.65
      + drift(p / vec2(95.0, 40.0) + vec2(13.0, 5.0) - uTime * vec2(0.075, 0.0)) * 0.35;
    under *= 1.0 + glass * (uFlicker * beat + uMist * mist);
  } else {
    under = nearTree ? behindAt(p) : photoAt(p);
  }

  vec3 c = under;
  if (nearTree) {
    // Das verschobene Blatt vor dem ruhenden Hintergrund. Ohne Verschiebung hebt sich alles auf, es bleibt das Foto.
    vec2 q = p - swayAt(p);
    float leaf = leafAt(q);
    if (leaf > 0.002) c = photoAt(q) + (1.0 - leaf) * (under - behindAt(q));
  }

  // Sonnenflecken: Sie wandern um wenige Punkte, und Blätter vor der Sonne machen sie ungleich hell.
  if (uSun > 0.0 && p.y > 300.0) {
    float before = sunAt(p);
    float roam = roamAt(p);
    if (roam > 0.0) {
      vec2 to = roam * (vec2(4.4, 2.6) * uWind.yz + 1.6 * vec2(drift(p / 120.0 + uTime * 0.11), drift(p / 90.0 - uTime * vec2(0.09, 0.13))));
      vec2 lane = vec2(dot(p, vec2(0.88, 0.47)) / 120.0, dot(p, vec2(-0.47, 0.88)) / 34.0);
      float shade = 0.6 * drift(lane + uTime * vec2(0.16, 0.07)) + 0.4 * drift(lane * 2.1 - uTime * vec2(0.23, 0.11));
      float now = exp(sunAt(p + to) * 3.2) - 1.0;
      float was = exp(before * 3.2) - 1.0;
      float gain = (1.0 + uSun * now * (1.0 + roam * (0.27 * shade + 0.06 * uWind.x))) / (1.0 + uSun * was);
      c *= pow(gain, 0.4545);
    }
  }
  color = vec4(c, 1.0);
}`

/** Staub: weiche Punkte, die nur im Licht aufleuchten */
const DUST_VERTEX = `#version 300 es
precision highp float;
precision highp sampler2D;
${COMMON}
uniform vec2 uFrom;
uniform vec2 uSpan;
/** Bildpunkte der Leinwand je Bildpunkt des Fotos */
uniform float uScale;
uniform float uTime;
uniform float uSun;
uniform float uDust;
out float vLight;
float dice(vec2 at) { return textureLod(uNoise, (mod(floor(at), 64.0) + 0.5) / 64.0, 0.0).r; }
void main() {
  float id = float(gl_VertexID);
  float span = 15.0 + 15.0 * dice(vec2(id, 3.0));
  float age = uTime / span + dice(vec2(id, 9.0)) * 7.0;
  float turn = floor(age);
  age -= turn;
  // Jedes Leben beginnt an einer anderen Stelle.
  vec2 home = vec2(dice(vec2(id, 17.0 + turn)), dice(vec2(id + 31.0, 40.0 + turn)));
  vec2 p = mix(vec2(470.0, 300.0), vec2(1250.0, 900.0), home);
  p += (age - 0.5) * vec2(46.0 + 60.0 * dice(vec2(id, 21.0)), -34.0 + 50.0 * dice(vec2(id, 27.0)));
  p += 15.0 * vec2(drift(vec2(id * 3.7, uTime * 0.17)), drift(vec2(id * 5.3 + 11.0, uTime * 0.14)));
  // In einer Lichtbahn ist ein Korn, wenn das Licht hinter ihm auf Wand oder Boden trifft.
  float light = 0.0;
  if (uSun > 0.0) {
    for (int k = 0; k < 6; k++) light = max(light, sunAt(p + float(k) * vec2(38.0, 20.5)));
    light = smoothstep(0.2, 0.62, light);
  } else {
    light = smoothstep(600.0, 660.0, p.x) * smoothstep(298.0, 318.0, p.y) * exp(-(p.y - 292.0) / 150.0);
  }
  float near = dice(vec2(id, 33.0));
  float glint = 0.72 + 0.28 * drift(vec2(uTime * 0.7, id * 2.3));
  vLight = uDust * light * glint * sin(3.14159 * age) * mix(0.9, 0.3, near * near);
  float wide = mix(4.2, 11.5, near * near * near);
  gl_PointSize = max(2.0, wide * uScale);
  vec2 at = (p - uFrom) / uSpan;
  gl_Position = vLight < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(at.x * 2.0 - 1.0, 1.0 - at.y * 2.0, 0.0, 1.0);
}`

const DUST = `#version 300 es
precision highp float;
uniform vec3 uMote;
in float vLight;
out vec4 color;
void main() {
  float r = length(gl_PointCoord * 2.0 - 1.0);
  float soft = max(0.0, 1.0 - r);
  color = vec4(uMote * vLight * soft * soft * (3.0 - 2.0 * soft), 0.0);
}`

export interface Studio {
  /** Zeichnet das Bild zu diesem Zeitpunkt in Sekunden. */
  draw: (seconds: number) => void
  /** Zeichnet ab jetzt gröber. false = Gröber geht es nicht, dann bleibt besser das Foto stehen. */
  coarser: () => boolean
  dispose: () => void
}

/** So lange liegt zwischen zwei Bildern, in Millisekunden */
export const FRAME_MS = 1000 / FPS

/** Lädt ein Bild und entpackt es, ohne die Seite anzuhalten. */
export async function loadImage(url: string) {
  const image = new Image()
  image.src = url
  await image.decode()
  return image
}

const rgb = (text: string): [number, number, number] => {
  const m = /^#([0-9a-f]{6})$/i.exec(text.trim())
  const n = m ? parseInt(m[1], 16) : 0xffe6bd
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

/** Welcher Ausschnitt des Fotos in einem Feld dieser Größe zu sehen ist, gerechnet wie `object-fit: cover` */
export function cropOf(width: number, height: number) {
  const scale = Math.max(width, height) / PHOTO
  const span = [width / scale, height / scale] as const
  return { scale, span, from: [(PHOTO - span[0]) * FOCUS[0], (PHOTO - span[1]) * FOCUS[1]] as const }
}

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve))

/** Wie weit der Luftzug die Zweige neigt: Schwingungen, die nie im selben Takt sind, dazu Phasen, in denen er fast ruht */
const leanAt = (t: number) => {
  const calm = 0.62 + 0.26 * Math.sin(t * 0.173 + 1.1) + 0.12 * Math.sin(t * 0.071)
  return calm * (0.55 * Math.sin(t * 0.83) + 0.3 * Math.sin(t * 1.31 + 1.7) + 0.15 * Math.sin(t * 2.17 + 4.1)) + 0.25 * Math.sin(t * 0.21 + 2.4)
}
const windAt = (t: number) =>
  [
    leanAt(t),
    0.6 * Math.sin(t * 0.29 + 0.4) + 0.4 * Math.sin(t * 0.47 + 2.2),
    0.6 * Math.sin(t * 0.23 + 3.1) + 0.4 * Math.sin(t * 0.53 + 0.9),
    leanAt(t - LATE),
  ] as const

/** Baut die Zeichnung auf. null = Das Gerät kann es nicht, dann bleibt das Foto stehen. */
export async function createStudio(
  canvas: HTMLCanvasElement,
  photo: HTMLImageElement,
  mask: HTMLImageElement,
  daytime: Daytime,
): Promise<Studio | null> {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'low-power',
  })
  if (!gl) return null

  const compile = (vertex: string, fragment: string) => {
    const program = gl.createProgram()
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)
      if (!shader) continue
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      gl.attachShader(program, shader)
      gl.deleteShader(shader)
    }
    gl.linkProgram(program)
    return program
  }
  const works = (program: WebGLProgram) => {
    if (gl.getProgramParameter(program, gl.LINK_STATUS)) return true
    if (gl.isContextLost()) return false
    const notes = gl.getAttachedShaders(program)?.map((s) => gl.getShaderInfoLog(s)).join('\n')
    console.error(gl.getProgramInfoLog(program), notes)
    return false
  }
  const behind = compile(VERTEX, BEHIND)
  const picture = compile(VERTEX, PICTURE)
  const dust = compile(DUST_VERTEX, DUST)
  // Das Gerät übersetzt die Zeichnung nebenher. Fragt man zu früh nach dem Ergebnis, stockt die Seite.
  const aside = gl.getExtension('KHR_parallel_shader_compile')
  if (aside) {
    const done = (program: WebGLProgram) => gl.getProgramParameter(program, aside.COMPLETION_STATUS_KHR) as boolean
    for (let k = 0; k < 120 && !gl.isContextLost() && ![behind, picture, dust].every(done); k++) await nextFrame()
  }
  if (![behind, picture, dust].every(works)) return null

  /** Feste Plätze: 0 Foto, 1 Maske, 2 Zufall, 3 Hintergrund ohne Blätter */
  const textures = [0, 1, 2, 3].map((unit) => {
    const texture = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    const wrap = unit === 2 ? gl.REPEAT : gl.CLAMP_TO_EDGE
    const small = unit === 0 || unit === 3 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, small)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    return texture
  })
  // Die Farben kommen unverändert aus der Datei, wie im <img>.
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
  gl.activeTexture(gl.TEXTURE0)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, photo)
  gl.generateMipmap(gl.TEXTURE_2D)
  gl.activeTexture(gl.TEXTURE1)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, mask)
  gl.activeTexture(gl.TEXTURE2)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 64, 64, 0, gl.RED, gl.UNSIGNED_BYTE, Uint8Array.from({ length: 4096 }, () => Math.random() * 256))
  gl.activeTexture(gl.TEXTURE3)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, TREE[2], TREE[3], 0, gl.RGBA, gl.UNSIGNED_BYTE, null)

  for (const program of [behind, picture, dust]) {
    gl.useProgram(program)
    ;['uPhoto', 'uMask', 'uNoise', 'uBehind'].forEach((name, unit) => gl.uniform1i(gl.getUniformLocation(program, name), unit))
  }

  const nothing = gl.createVertexArray()
  gl.bindVertexArray(nothing)
  const target = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, target)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, textures[3], 0)
  gl.viewport(0, 0, TREE[2], TREE[3])
  gl.useProgram(behind)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  gl.deleteFramebuffer(target)
  gl.deleteProgram(behind)
  gl.activeTexture(gl.TEXTURE3)
  gl.generateMipmap(gl.TEXTURE_2D)

  const at = (program: WebGLProgram, name: string) => gl.getUniformLocation(program, name)
  const light = LIGHT[daytime]
  gl.useProgram(picture)
  gl.uniform1f(at(picture, 'uSun'), light.sun)
  gl.uniform1f(at(picture, 'uLeaves'), light.leaves)
  gl.uniform1f(at(picture, 'uFlicker'), light.flicker)
  gl.uniform1f(at(picture, 'uMist'), light.mist)
  gl.useProgram(dust)
  gl.uniform1f(at(dust, 'uSun'), light.sun)
  gl.uniform1f(at(dust, 'uDust'), light.dust)
  gl.uniform3fv(at(dust, 'uMote'), rgb(getComputedStyle(canvas).getPropertyValue('--wn-mote')))
  const p = { from: at(picture, 'uFrom'), span: at(picture, 'uSpan'), level: at(picture, 'uLevel'), time: at(picture, 'uTime'), wind: at(picture, 'uWind') }
  const d = { from: at(dust, 'uFrom'), span: at(dust, 'uSpan'), scale: at(dust, 'uScale'), time: at(dust, 'uTime') }
  gl.disable(gl.DITHER)
  gl.blendFunc(gl.ONE, gl.ONE)

  let grade = 0
  return {
    draw(seconds) {
      const width = canvas.clientWidth
      const height = canvas.clientHeight
      if (!width || !height || gl.isContextLost()) return
      const { scale, span, from } = cropOf(width, height)
      const ratio = Math.min(window.devicePixelRatio || 1, RATIOS[grade], FINEST / scale)
      const w = Math.round(width * ratio)
      const h = Math.round(height * ratio)
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      gl.viewport(0, 0, w, h)
      gl.disable(gl.BLEND)
      gl.useProgram(picture)
      gl.uniform2f(p.from, from[0], from[1])
      gl.uniform2f(p.span, span[0], span[1])
      gl.uniform1f(p.level, scale * ratio > 0.85 ? -1 : Math.max(0, -Math.log2(scale * ratio) - 0.55))
      gl.uniform1f(p.time, seconds)
      gl.uniform4f(p.wind, ...windAt(seconds))
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.enable(gl.BLEND)
      gl.useProgram(dust)
      gl.uniform2f(d.from, from[0], from[1])
      gl.uniform2f(d.span, span[0], span[1])
      gl.uniform1f(d.scale, scale * ratio)
      gl.uniform1f(d.time, seconds)
      gl.drawArrays(gl.POINTS, 0, MOTES)
    },
    coarser() {
      if (grade >= RATIOS.length - 1) return false
      // Stufen überspringen, die auf diesem Display nichts ändern
      const now = window.devicePixelRatio || 1
      do grade++
      while (grade < RATIOS.length - 1 && RATIOS[grade] >= now)
      return true
    },
    dispose() {
      for (const program of [picture, dust]) gl.deleteProgram(program)
      for (const texture of textures) gl.deleteTexture(texture)
      gl.deleteVertexArray(nothing)
      // Den Speicher der Grafikeinheit erst freigeben, wenn das Feld wirklich weg ist.
      window.setTimeout(() => {
        if (!canvas.isConnected) gl.getExtension('WEBGL_lose_context')?.loseContext()
      })
    },
  }
}
