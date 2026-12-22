/*
 * Das Wasser im Atemkreis: eine Welle, die von oben gesehen über den Sand läuft und wieder
 * zurückfließt. Gezeichnet wird mit WebGL direkt auf der Grafikeinheit, ohne Zusatzbibliothek und
 * ohne Bilddatei. Kann das Gerät das nicht, gibt `createWater` null zurück, und
 * src/screens/Breathing.tsx zeigt den einfachen Kreis.
 *
 * Alle Längen zählen ab der Mitte, 1 ist der Rand des Feldes.
 */

export interface WaterState {
  /** Vergangene Zeit in Sekunden. Steht sie still, steht auch das Wasser. */
  seconds: number
  /** Bis hierhin reicht das Wasser */
  reach: number
  /** Bis hierhin ist der Sand noch nass */
  wet: number
  /** Wie schnell das Wasser gerade läuft: 1 = schnell nach außen, -1 = schnell zurück, 0 = steht */
  flow: number
}

export interface Water {
  draw: (state: WaterState) => void
  dispose: () => void
}

/** Schärfer als zwei Bildpunkte je Punkt sieht man beim Wasser nicht, es kostet nur Akku. */
const MAX_RATIO = 2

/** Die Farben stehen in src/walnut.css, am Abend gelten dort andere. */
const COLORS = {
  uSand: '--wn-sand',
  uWet: '--wn-sand-wet',
  uShallow: '--wn-sea-shallow',
  uSea: '--wn-sea',
  uDeep: '--wn-sea-deep',
  uFoam: '--wn-foam',
  uGlow: '--wn-sea-glow',
}

const VERTEX = `
attribute vec2 aPoint;
void main() { gl_Position = vec4(aPoint, 0.0, 1.0); }
`

const FRAGMENT = `
precision highp float;

uniform vec2 uSize;
uniform float uTime, uReach, uTrail, uFlow;
uniform vec3 uSand, uWet, uShallow, uSea, uDeep, uFoam, uGlow;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

vec2 hash2(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float clouds(vec2 p) {
  float sum = 0.0, part = 0.5;
  for (int i = 0; i < 3; i++) {
    sum += part * noise(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.7;
    part *= 0.5;
  }
  return sum;
}

/* Netz aus Blasen: 0 mitten in einer Blase, 1 auf der Haut dazwischen */
float bubbles(vec2 p, float t) {
  vec2 cell = floor(p), f = fract(p);
  float near = 8.0, next = 8.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 o = 0.5 + 0.42 * sin(t + 6.2831 * hash2(cell + g));
      float d = length(g + o - f);
      if (d < near) { next = near; near = d; } else if (d < next) { next = d; }
    }
  }
  return 1.0 - smoothstep(0.0, 0.34, next - near);
}

/* Lichtlinien, wie sie die Sonne durch bewegtes Wasser wirft: dort hell, wo sich zwei Kämme treffen */
float sunlight(vec2 p, float t) {
  float one = 1.0 - abs(2.0 * noise(p + vec2(t, 0.4 * t)) - 1.0);
  float two = 1.0 - abs(2.0 * noise(p * 1.37 + vec2(9.0 - 0.7 * t, 4.0 + t)) - 1.0);
  return pow(one, 5.0) * 0.45 + pow(one * two, 6.0) * 0.8 + pow(two, 7.0) * 0.3;
}

void main() {
  vec2 p = (gl_FragCoord.xy * 2.0 - uSize) / uSize.y;
  float r = length(p);
  if (r > 1.0) { gl_FragColor = vec4(0.0); return; }
  vec2 dir = p / max(r, 0.001);
  float rush = abs(uFlow);
  float back = max(0.0, -uFlow);

  /* Sand mit feinen Körnern, nass etwas dunkler */
  float dune = clouds(p * 3.2 + 7.0) - 0.45;
  float grain = hash(floor(gl_FragCoord.xy * 0.75)) - 0.5;
  vec3 color = uSand * (1.0 + dune * 0.12 + grain * 0.06);
  float lobes = noise(dir * 1.9 + uTime * 0.13 + 20.0) - 0.5
    + 0.5 * (noise(dir * 4.6 - uTime * 0.19 + 40.0) - 0.5);
  float trail = uTrail + lobes * 0.05 + 0.01;
  float damp = 1.0 - smoothstep(-0.05, 0.008, r - trail);
  color = mix(color, uWet * (1.0 + dune * 0.1 + grain * 0.03), damp);

  /* Der Saum schlägt aus, solange das Wasser läuft, und legt sich ruhig an die Linie. */
  float edge = uReach + lobes * (0.012 + 0.06 * rush);
  float into = edge - r;

  /* Alles im Wasser wandert mit nach außen und wieder zurück. */
  vec2 q = p / mix(1.0, uReach / 0.9, 0.6);
  vec2 bend = vec2(noise(q * 2.3 + uTime * 0.13 + 5.0), noise(q * 2.3 - uTime * 0.11 + 15.0)) - 0.5;
  /* Der Schaum ist verwirbelt und stellenweise aufgerissen, sonst sähe er aus wie ein Kachelmuster. */
  vec2 curl = vec2(noise(q * 7.0 + uTime * 0.2), noise(q * 7.0 + 31.0 - uTime * 0.16)) - 0.5;
  float torn = smoothstep(0.3, 0.62, clouds(q * 4.6 + curl * 0.8 + uTime * 0.05));
  float net = bubbles(q * 8.5 + bend * 2.2 + curl * 1.5, uTime * 0.5) * (0.25 + 0.75 * torn);
  float fine = bubbles(q * 19.0 - bend * 2.6 + curl * 2.2 + 3.0, uTime * 0.7);

  /* Schaumreste, die das ablaufende Wasser auf dem Sand liegen lässt */
  float left = damp * smoothstep(0.0, 0.05, -into) * smoothstep(0.02, 0.16, trail - edge);
  color = mix(color, uFoam, left * max(net, fine * 0.5 * torn) * 0.5 * (0.4 + 0.6 * back));

  /* Wasser: am Rand flach und durchscheinend, zur Mitte hin tief */
  float body = smoothstep(-0.004, 0.012, into);
  float depth = clamp(into / (0.04 + 0.6 * uReach), 0.0, 1.0);
  vec3 sea = mix(uShallow, uSea, smoothstep(0.0, 0.3, depth));
  sea = mix(sea, uDeep, smoothstep(0.14, 0.68, depth));
  /* Hinter der Schrift bleibt das Wasser ruhig und dunkel, damit sie gut zu lesen ist. */
  float clear = 1.0 - 0.75 * (1.0 - smoothstep(0.7, 1.25, length(p / vec2(0.36, 0.21))));
  float calm = (1.0 - 0.6 * smoothstep(0.35, 0.95, depth)) * clear;
  sea = mix(uDeep, sea, 0.35 + 0.65 * clear);
  float swell = sin(r / uReach * 8.0 - uTime * 0.8 + (bend.x + bend.y) * 6.0);
  sea *= 1.0 + 0.08 * swell * calm + 0.07 * dot(p, vec2(-0.5, 0.7));
  float light = sunlight(q * 5.2 + bend * 3.0 + curl * 0.9, uTime * 0.32);
  sea = mix(sea, uFoam, clamp(light, 0.0, 1.0) * 0.42 * calm);
  color = mix(color, sea, body * mix(0.72, 1.0, smoothstep(0.0, 0.09, into)));

  /* Schaum: ein heller Saum, dahinter löst er sich in Blasen auf */
  float width = 0.05 + 0.10 * rush;
  float near = body * (1.0 - smoothstep(0.0, width, into));
  float rim = exp(-pow((into - 0.008) / 0.011, 2.0));
  float foam = max(rim * 0.95, near * near * (0.3 + 0.7 * max(net, fine)));
  foam = max(foam, body * (1.0 - smoothstep(width, width * 2.6, into)) * max(net, fine * 0.45 * torn) * (0.12 + 0.5 * rush));
  color = mix(color, uFoam, clamp(foam, 0.0, 1.0) * max(clear, rim));

  /* Meeresleuchten: Am Abend glimmt der Saum, dazu ein paar Funken im Wasser. Am Tag ist uGlow schwarz. */
  vec2 spot = floor(q * 26.0);
  vec2 seed = hash2(spot + 3.0);
  float spark = (1.0 - smoothstep(0.0, 0.32, length(fract(q * 26.0) - 0.25 - 0.5 * seed)))
    * step(0.93, hash(spot + 9.0)) * pow(0.5 + 0.5 * sin(uTime * (0.7 + seed.x) + seed.y * 6.28), 4.0);
  color += uGlow * (exp(-abs(into) / 0.055) * (0.3 + 0.5 * rush) + spark * body * calm * 0.9);

  /* Der Sand läuft nach außen in die Seite aus. */
  float shown = max(1.0 - smoothstep(0.9, 1.0, r), body);
  gl_FragColor = vec4(clamp(color, 0.0, 1.0) * shown, shown);
}
`

function parseColor(value: string): [number, number, number] {
  const hex = /^#([0-9a-f]{6})$/i.exec(value.trim())
  if (!hex) return [0, 0, 0]
  const all = parseInt(hex[1], 16)
  return [((all >> 16) & 255) / 255, ((all >> 8) & 255) / 255, (all & 255) / 255]
}

export function createWater(canvas: HTMLCanvasElement): Water | null {
  const gl = canvas.getContext('webgl', { antialias: false, powerPreference: 'low-power' })
  if (!gl || gl.isContextLost()) return null

  const shader = (type: number, source: string) => {
    const made = gl.createShader(type)
    if (!made) return null
    gl.shaderSource(made, source)
    gl.compileShader(made)
    return made
  }
  const vertex = shader(gl.VERTEX_SHADER, VERTEX)
  const fragment = shader(gl.FRAGMENT_SHADER, FRAGMENT)
  const program = gl.createProgram()
  if (!vertex || !fragment || !program) return null
  gl.attachShader(program, vertex)
  gl.attachShader(program, fragment)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn('Wasser im Atemkreis:', gl.getShaderInfoLog(fragment) || gl.getProgramInfoLog(program))
    return null
  }
  gl.useProgram(program)

  // Ein Dreieck, das über das ganze Feld reicht
  const points = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, points)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const point = gl.getAttribLocation(program, 'aPoint')
  gl.enableVertexAttribArray(point)
  gl.vertexAttribPointer(point, 2, gl.FLOAT, false, 0, 0)

  const place = (name: string) => gl.getUniformLocation(program, name)
  const style = getComputedStyle(canvas)
  for (const [name, variable] of Object.entries(COLORS)) {
    gl.uniform3fv(place(name), parseColor(style.getPropertyValue(variable)))
  }
  const size = place('uSize')
  const time = place('uTime')
  const reach = place('uReach')
  const trail = place('uTrail')
  const flow = place('uFlow')

  return {
    draw(state) {
      const side = Math.round(canvas.clientWidth * Math.min(MAX_RATIO, window.devicePixelRatio || 1))
      if (side === 0) return
      if (canvas.width !== side) {
        canvas.width = side
        canvas.height = side
        gl.viewport(0, 0, side, side)
      }
      gl.uniform2f(size, side, side)
      gl.uniform1f(time, state.seconds)
      gl.uniform1f(reach, state.reach)
      gl.uniform1f(trail, state.wet)
      gl.uniform1f(flow, state.flow)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    dispose() {
      gl.deleteProgram(program)
      gl.deleteShader(vertex)
      gl.deleteShader(fragment)
      gl.deleteBuffer(points)
      // Den Speicher der Grafikeinheit erst freigeben, wenn das Feld wirklich weg ist.
      window.setTimeout(() => {
        if (!canvas.isConnected) gl.getExtension('WEBGL_lose_context')?.loseContext()
      })
    },
  }
}
