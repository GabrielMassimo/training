// Kleine Rechenhelfer für den 3D-Körper: Vektoren, Drehungen (Quaternionen), starre Lagen und
// 4×4-Matrizen für WebGL. Ohne Zusatzbibliothek, auch im Bauskript (scripts/make-body.mjs) benutzt.

export type Vec = [number, number, number]
/** Drehung als Quaternion x, y, z, w */
export type Quat = [number, number, number, number]
/** Lage eines Knochens im Raum: erst drehen, dann verschieben */
export interface Frame {
  q: Quat
  p: Vec
}

export const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const mul = (a: Vec, s: number): Vec => [a[0] * s, a[1] * s, a[2] * s]
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
export const len = (a: Vec) => Math.hypot(a[0], a[1], a[2])
export const unit = (a: Vec): Vec => mul(a, 1 / (len(a) || 1))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const lerpV = (a: Vec, b: Vec, t: number): Vec => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
]
export const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
/** Sanfter Übergang von 0 auf 1, während x von a nach b läuft */
export const ease = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a))
  return t * t * t * (t * (t * 6 - 15) + 10)
}

export const qMul = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
]
export const qInv = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]]
export const qRot = (q: Quat, v: Vec): Vec => {
  const u: Vec = [q[0], q[1], q[2]]
  const t = mul(cross(u, v), 2)
  return add(add(v, mul(t, q[3])), cross(u, t))
}
/** Drehung um eine Achse, Winkel in Grad */
export const turn = (axis: Vec, deg: number): Quat => {
  const h = (deg * Math.PI) / 360
  const s = Math.sin(h)
  const a = unit(axis)
  return [a[0] * s, a[1] * s, a[2] * s, Math.cos(h)]
}
/** Drehung aus drei Achsen (die Spalten einer Drehmatrix) */
export const qAxes = (x: Vec, y: Vec, z: Vec): Quat => {
  const t = x[0] + y[1] + z[2]
  if (t > 0) {
    const s = Math.sqrt(t + 1) * 2
    return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]
  }
  if (x[0] > y[1] && x[0] > z[2]) {
    const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2
    return [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]
  }
  if (y[1] > z[2]) {
    const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2
    return [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]
  }
  const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2
  return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s]
}
export const slerp = (a: Quat, b: Quat, t: number): Quat => {
  let c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]
  const sign = c < 0 ? -1 : 1
  c *= sign
  let wa = 1 - t
  let wb = t
  if (c < 0.9995) {
    const o = Math.acos(c)
    const s = Math.sin(o)
    wa = Math.sin((1 - t) * o) / s
    wb = Math.sin(t * o) / s
  }
  wb *= sign
  const q: Quat = [
    a[0] * wa + b[0] * wb,
    a[1] * wa + b[1] * wb,
    a[2] * wa + b[2] * wb,
    a[3] * wa + b[3] * wb,
  ]
  const n = Math.hypot(...q)
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n]
}

export const toWorld = (f: Frame, v: Vec): Vec => add(qRot(f.q, v), f.p)
export const toLocal = (f: Frame, v: Vec): Vec => qRot(qInv(f.q), sub(v, f.p))
export const chain = (parent: Frame, child: Frame): Frame => ({
  q: qMul(parent.q, child.q),
  p: toWorld(parent, child.p),
})

/** 4×4-Matrix, Spalte für Spalte, wie WebGL sie erwartet */
export type Mat4 = Float32Array

export const matMul = (a: Mat4, b: Mat4): Mat4 => {
  const o = new Float32Array(16)
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      o[c * 4 + r] =
        a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]
  return o
}
export const perspective = (fovDeg: number, aspect: number, near: number, far: number): Mat4 => {
  const f = 1 / Math.tan((fovDeg * Math.PI) / 360)
  const o = new Float32Array(16)
  o[0] = f / aspect
  o[5] = f
  o[10] = (far + near) / (near - far)
  o[11] = -1
  o[14] = (2 * far * near) / (near - far)
  return o
}
export const ortho = (half: number, near: number, far: number): Mat4 => {
  const o = new Float32Array(16)
  o[0] = 1 / half
  o[5] = 1 / half
  o[10] = -2 / (far - near)
  o[14] = -(far + near) / (far - near)
  o[15] = 1
  return o
}
export const lookAt = (eye: Vec, target: Vec, up: Vec = [0, 1, 0]): Mat4 => {
  const z = unit(sub(eye, target))
  const x = unit(cross(up, z))
  const y = cross(z, x)
  return new Float32Array([
    x[0], y[0], z[0], 0,
    x[1], y[1], z[1], 0,
    x[2], y[2], z[2], 0,
    -dot(x, eye), -dot(y, eye), -dot(z, eye), 1,
  ])
}
