import { Component, type ReactNode } from 'react'

interface Props {
  onFail: () => void
  children: ReactNode
}

/**
 * Geht darin etwas schief, fehlt nur dieser Teil und nicht die ganze App. Das passiert zum Beispiel, wenn
 * beim allerersten Öffnen das Netz abreißt, bevor alles auf dem Gerät liegt.
 */
export class Guard extends Component<Props, { broken: boolean }> {
  state = { broken: false }

  static getDerivedStateFromError() {
    return { broken: true }
  }

  componentDidCatch(error: unknown) {
    console.error(error)
    this.props.onFail()
  }

  render() {
    return this.state.broken ? null : this.props.children
  }
}
