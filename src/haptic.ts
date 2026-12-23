/*
 * Ein leiser Tick unter dem Finger, wenn etwas geschafft oder verstellt ist. Safari kennt dafür keine
 * eigene Funktion, aber der Schalter von iOS (`<input type="checkbox" switch>`, ab iOS 18) tickt beim
 * Umlegen. Ein unsichtbarer Schalter leiht uns diesen Tick. Kann das Gerät es nicht, passiert nichts.
 * Nur direkt in einem Tipp aufrufen.
 */

let label: HTMLLabelElement | null = null

export function tick(): void {
  try {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(8)
      return
    }
    if (!label) {
      const input = document.createElement('input')
      input.type = 'checkbox'
      input.setAttribute('switch', '')
      label = document.createElement('label')
      label.setAttribute('aria-hidden', 'true')
      label.style.display = 'none'
      label.append(input)
      document.head.append(label)
    }
    label.click()
  } catch {
    // Ohne Tick geht alles genauso.
  }
}
