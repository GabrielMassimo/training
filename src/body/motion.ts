// Was alle Dehnübungen in 3D gemeinsam haben: wie eine Übung beschrieben ist, wann welcher Teil
// läuft, und Helfer für Haltungen, die öfter vorkommen (knien, Hand auflegen).

import { add, clamp01, cross, dot, ease, lerp, mul, qAxes, qMul, qRot, sub, turn, unit, type Quat, type Vec } from './math.ts'
import { JOINT, SHIN, THIGH, type Body, type Bone, type Pose } from './rig.ts'

export type Side = 'L' | 'R'
export const X: Vec = [1, 0, 0]
export const Y: Vec = [0, 1, 0]
export const Z: Vec = [0, 0, 1]

/** Worauf eine leuchtende Stelle zu sehen ist. Mehrere davon lassen sich zusammenzählen. */
export const ON = { shirt: 1, shorts: 2, legs: 4, arms: 8 }

/** Ein Stück der leuchtenden Stelle: eine Strecke am Körper, in der Grundstellung angegeben. */
export interface Glow {
  from: [Bone, Vec]
  to: [Bone, Vec]
  radius: number
  on: number
  /** Zu welcher von zwei Stellen das Stück gehört. Nur Katze-Kuh hat zwei, die sich abwechseln. */
  group?: 0 | 1
}

/** Wo die Vorführung gerade steht */
export interface Moment {
  /** Punkt des Wegs, 0 = lockere Haltung */
  way: number
  /** 0 = ausgeatmet, 1 = eingeatmet */
  breath: number
  /** Wie stark die beiden Stellen leuchten, 0 bis 1 */
  glow: [number, number]
  /** Welcher der Texte dazu gehört */
  part: number
}

/** Wo die Uhr der Runde steht, in Millisekunden: Einrichten und Dehnen (0 = noch beim Einrichten) */
export interface Clock {
  prep: number
  hold: number
}

/** Eine Dehnübung in 3D, gezeichnet für die erste Seite. Für die zweite wird sie gespiegelt. */
export interface Motion {
  /** Die Haltung am Punkt `way` des Wegs */
  body: (way: number, breath: number) => Body
  /** An diesen Punkten des Wegs berechnet das Bauskript die Form genau. */
  keys: number[]
  /** Der Punkt, an dem die Dehnung erreicht ist */
  end: number
  /**
   * Wo die Vorführung steht. Sie hängt an der Uhr der Runde: `prep` = Millisekunden seit Beginn des
   * Einrichtens, `hold` = Millisekunden seit Beginn des Dehnens (0 = noch beim Einrichten),
   * `prepAll` = so lange dauert das Einrichten insgesamt.
   */
  at: (prep: number, hold: number, prepAll: number) => Moment
  /** So lange dauert es beim Einrichten, bis die Figur bereit ist, in Millisekunden */
  lead: number
  /** Nach so vielen Millisekunden Dehnen ist die Haltung erreicht. */
  settled: number
  /**
   * So viele Millisekunden vom Dehnen gehören zur Vorführung vor der Übung. Fehlt die Angabe, geht
   * die Figur einmal in die Dehnung und bleibt kurz dort.
   */
  previewed?: number
  /**
   * Bei „Bewegung reduzieren" steht die Figur in der Dehnung still. Wechselt eine Übung zwischen
   * Haltungen, stehen hier die Punkte des Wegs zu den einzelnen Texten.
   */
  still?: number[]
  /** Was gerade zu tun ist. `second` = zweite Seite */
  texts: (second: boolean) => string[]
  glows: Glow[]
  /** Blick: Grad um die Figur herum und von oben, worauf er zielt, wie viel Breite und Höhe (m) ins Bild muss */
  view: { around: number; above: number; target: Vec; wide: number; high: number }
  /** Die Matte: Mitte und halbe Größe. null = keine Matte */
  mat: { z: number; wide: number; long: number } | null
  /** Mitte und halbe Größe des Bereichs, in dem Schatten fallen */
  shade: { middle: Vec; half: number }
  /** Kisten, aus denen ein Türrahmen besteht: zwei gegenüberliegende Ecken */
  boxes?: [Vec, Vec][]
}

export const MAT = { z: 0.09, wide: 0.33, long: 0.93 }

/** Ein ruhiger Atemzug, ein und aus */
export const BREATH_MS = 6000
export const wave = (ms: number, period = BREATH_MS) => 0.5 - 0.5 * Math.cos((ms / period) * 2 * Math.PI)

/** Ein Wert, der weich durch feste Punkte läuft: [Stelle, Wert] */
export function track(keys: [number, Vec][], s: number): Vec {
  if (s <= keys[0][0]) return keys[0][1]
  const last = keys.length - 1
  if (s >= keys[last][0]) return keys[last][1]
  const i = keys.findIndex((_, n) => n < last && s < keys[n + 1][0])
  const [s0, a] = keys[i]
  const [s1, b] = keys[i + 1]
  const slope = (n: number): Vec =>
    n === 0 || n === last
      ? [0, 0, 0]
      : mul(sub(keys[n + 1][1], keys[n - 1][1]), 1 / (keys[n + 1][0] - keys[n - 1][0]))
  const h = s1 - s0
  const t = (s - s0) / h
  const ma = mul(slope(i), h)
  const mb = mul(slope(i + 1), h)
  const t2 = t * t
  const t3 = t2 * t
  return add(
    add(mul(a, 2 * t3 - 3 * t2 + 1), mul(ma, t3 - 2 * t2 + t)),
    add(mul(b, -2 * t3 + 3 * t2), mul(mb, t3 - t2)),
  )
}
/** Dasselbe für eine einzelne Zahl */
export const line = (keys: [number, number][], s: number) =>
  track(keys.map(([at, v]) => [at, [v, 0, 0]]), s)[0]

interface Hold {
  /** Der Weg beim Einrichten: [Millisekunden, Punkt des Wegs] */
  enter: [number, number][]
  end: number
  /** So lange dauert der letzte Teil in die Dehnung. Er beginnt mit dem Dehnen. */
  push: number
  /** Ab wann welcher Text beim Einrichten gilt, in Millisekunden. Danach kommen einer für den Weg in die Dehnung und einer fürs Halten. */
  parts: number[]
}

/** Ablauf einer Dehnung, die gehalten wird: beim Einrichten in Stellung gehen, dann in die Dehnung und bleiben. */
export function holding({ enter, end, push, parts }: Hold): Motion['at'] {
  const ready = enter[enter.length - 1]
  return (prep, hold, prepAll) => {
    if (hold <= 0) {
      const part = parts.filter((ms) => ms <= prep).length - 1
      // Bleibt noch Zeit, atmet die Figur ruhig weiter. Bis zum Beginn der Dehnung ist sie wieder still.
      const calm = ease(prepAll, prepAll - 1500, prep)
      const breath = prep > ready[0] ? wave(prep - ready[0]) * calm : 0
      return { way: line(enter, prep), breath, glow: [0, 0], part: Math.max(0, part) }
    }
    const t = ease(0, push, hold)
    const breath = hold > push ? wave(hold - push) : 0
    // Beim Ausatmen geht es tiefer in die Dehnung, dann leuchtet es am stärksten.
    const glow = clamp01((t - 0.15) / 0.85) * (1 - 0.35 * breath)
    // Der Text zum Weg bleibt so lange stehen, bis man ihn in Ruhe gelesen hat.
    const part = parts.length + (hold > push + 3500 ? 1 : 0)
    return { way: lerp(ready[1], end, t), breath, glow: [glow, 0], part }
  }
}

/** So lange bleibt eine vorgeführte Dehnung stehen, und so lange dauert danach der Weg zurück. */
const LINGER_MS = 2000
const RETURN_MS = 1300

/** So lange dauert die Vorführung einer Übung, ohne den Weg zurück */
export const previewMs = (motion: Motion) => motion.lead + (motion.previewed ?? motion.settled + LINGER_MS)
/** Dasselbe mit dem Weg zurück */
export const previewAllMs = (motion: Motion) => previewMs(motion) + RETURN_MS

/** Die ganze Übung einmal vorgeführt: in Stellung, in die Dehnung, dann weich hinüber zu `after` */
export function preview(motion: Motion, ms: number, after: Moment): Moment {
  const t = Math.min(ms, previewMs(motion))
  const own = motion.at(Math.min(t, motion.lead), Math.max(0, t - motion.lead), motion.lead)
  if (ms <= previewMs(motion)) return own
  const back = ease(previewMs(motion), previewAllMs(motion), ms)
  return {
    way: lerp(own.way, after.way, back),
    breath: lerp(own.breath, after.breath, back),
    glow: [lerp(own.glow[0], after.glow[0], back), lerp(own.glow[1], after.glow[1], back)],
    part: after.part,
  }
}

/**
 * Wo eine Übung nach der Uhr der Runde steht. Mit `first` zeigt die Figur beim Einrichten erst die
 * ganze Übung, geht dann in Stellung und wartet dort, bis das Dehnen beginnt.
 */
export function momentAt(motion: Motion, { prep, hold }: Clock, prepAll: number, first: boolean): Moment {
  if (hold > 0 || !first) return motion.at(prep, hold, prepAll)
  const shown = previewAllMs(motion)
  const rest = Math.max(1, prepAll - shown)
  const since = Math.max(0, prep - shown)
  // Die Texte zum Einrichten teilen sich die Zeit, die nach der Vorführung bleibt.
  const count = motion.at(motion.lead, 0, motion.lead).part + 1
  const ready = {
    ...motion.at(motion.lead + since, 0, motion.lead + rest),
    part: Math.min(count - 1, Math.floor((since / rest) * count)),
  }
  return prep < shown ? preview(motion, prep, ready) : ready
}

/** Lage einer Hand: Finger zeigen nach `fingers`, die Handfläche schaut nach `palm`. */
export const hand = (side: Side, fingers: Vec, palm: Vec): Quat => {
  const y = mul(unit(fingers), -1)
  const out = side === 'L' ? mul(palm, -1) : palm
  const x = unit(sub(out, mul(y, dot(out, y))))
  return qAxes(x, y, cross(x, y))
}
/** Spiegelt einen Ort oder eine Richtung der linken auf die rechte Seite */
export const forSide = (side: Side, v: Vec): Vec => (side === 'L' ? v : [-v[0], v[1], v[2]])

/** Höhe des Kniegelenks, wenn das Knie auf der Matte liegt */
export const KNEE_Y = 0.057
/** Fuß flach nach hinten abgelegt */
export const LYING = 157
/** Vom liegenden Knie steigt der Unterschenkel zum Knöchel etwas an. */
const RISE = 0.022

/**
 * Kniendes Bein: Das Knie liegt bei z = 0 am Boden, der Oberschenkel ist um `back` Grad nach hinten
 * gekippt. `knee` und `ankle` sind die Abstände von der Mitte. Liefert Hüfte und Bein.
 */
export function kneeling(side: Side, back: number, knee: number, ankle: number) {
  const a = (back * Math.PI) / 180
  const r = Math.sqrt(THIGH ** 2 - (knee - JOINT.thighL[0]) ** 2)
  const hip = forSide(side, [JOINT.thighL[0], KNEE_Y + r * Math.cos(a), -r * Math.sin(a)])
  const k = forSide(side, [knee, KNEE_Y, 0])
  const deep = Math.sqrt(SHIN ** 2 - RISE ** 2 - (knee - ankle) ** 2)
  const end = forSide(side, [ankle, KNEE_Y + RISE, -deep])
  const inward = (Math.atan2(knee - ankle, deep) * 180) / Math.PI
  const leg: Pose['legs'][Side] = {
    ankle: end,
    pole: sub(k, mul(add(hip, end), 0.5)),
    foot: qMul(turn(Y, side === 'L' ? inward : -inward), turn(X, LYING)),
  }
  return { hip, leg }
}

/** Vom Punkt zwischen den Hüftgelenken aus: wo das Becken sitzt, wenn es um `pitch` Grad nach vorn geneigt ist */
export const pelvisAt = (hips: Vec, pitch: number): Vec =>
  add(hips, qRot(turn(X, pitch), sub(JOINT.pelvis, [0, JOINT.thighL[1], JOINT.thighL[2]])))

/** Höhe der Schultern über den Hüftgelenken bei dieser Neigung von Becken, Lende und Brustkorb */
function shoulderRise(pitch: number, spine: number, chest: number) {
  const parts: [Vec, number][] = [
    [sub(JOINT.spine, [0, JOINT.thighL[1], 0]), pitch],
    [sub(JOINT.chest, JOINT.spine), pitch + spine],
    [sub([0, JOINT.armL[1], JOINT.armL[2]], JOINT.chest), pitch + spine + chest],
  ]
  return parts.reduce((sum, [v, deg]) => sum + qRot(turn(X, deg), v)[1], 0)
}
/** Wie weit das Becken geneigt sein muss, damit die Schultern so hoch über den Hüftgelenken liegen */
export function pitchFor(rise: number, spine: number, chest: number) {
  let [low, high] = [0, 170]
  for (let i = 0; i < 24; i++) {
    const mid = (low + high) / 2
    if (shoulderRise(mid, spine, chest) > rise) low = mid
    else high = mid
  }
  return (low + high) / 2
}
