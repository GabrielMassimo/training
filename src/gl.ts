// Gemeinsame Helfer für alles, was mit WebGL 2 gezeichnet wird: Dehnfigur, Muskelfigur und Baum

/**
 * Legt ein Programm für die Grafikeinheit an und lässt es übersetzen. Ob das geklappt hat, fragt erst
 * `settle`: Wer zu früh fragt, hält die ganze Seite an, bis die Grafikeinheit fertig ist.
 */
export function build(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
  const program = gl.createProgram()
  for (const [kind, text] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(kind)
    if (!shader) throw new Error('Kein WebGL')
    gl.shaderSource(shader, text)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  const known = new Map<string, WebGLUniformLocation | null>()
  const at = (name: string) => {
    if (!known.has(name)) known.set(name, gl.getUniformLocation(program, name))
    return known.get(name) ?? null
  }
  return { program, at }
}
export type Program = ReturnType<typeof build>

const nextFrame = () => new Promise((done) => requestAnimationFrame(done))
/** Länger als so viele Bilder wird nicht gewartet, dann wird eben doch gefragt. */
const PATIENCE = 180

/**
 * Wartet, bis alles übersetzt ist, ohne die Seite anzuhalten. Liefert false, wenn die Zeichnung inzwischen
 * nicht mehr gebraucht wird (`wanted`): Dann ist auch schon aufgeräumt.
 */
export async function settle(gl: WebGL2RenderingContext, programs: Program[], wanted: () => boolean): Promise<boolean> {
  const aside = gl.getExtension('KHR_parallel_shader_compile')
  const done = ({ program }: Program) => gl.getProgramParameter(program, aside!.COMPLETION_STATUS_KHR) as boolean
  if (aside) for (let k = 0; k < PATIENCE && wanted() && !gl.isContextLost() && !programs.every(done); k++) await nextFrame()
  if (!wanted()) {
    for (const { program } of programs) gl.deleteProgram(program)
    return false
  }
  for (const { program } of programs) {
    if (gl.isContextLost()) break
    if (gl.getProgramParameter(program, gl.LINK_STATUS)) continue
    const notes = gl.getAttachedShaders(program)?.map((shader) => gl.getShaderInfoLog(shader)).join('\n')
    throw new Error(`${gl.getProgramInfoLog(program) ?? 'Programm'}\n${notes ?? ''}`)
  }
  return true
}
