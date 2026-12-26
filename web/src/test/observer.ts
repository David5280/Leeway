/** A ResizeObserver that finds every element this wide, for a drawing that fits its width. */
export const observerAt = (width: number) =>
  class {
    constructor(private readonly found: (entries: unknown[]) => void) {}
    observe = () => this.found([{ contentRect: { width } }])
    disconnect = () => {}
  }
