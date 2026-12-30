import { Component, Suspense, type ReactNode } from 'react';

interface LazyBoundaryProps {
  children: ReactNode;
  loading: ReactNode;
  /** Se muestra si el archivo no se pudo descargar (sin conexión o tras publicar otra versión). */
  failed: ReactNode;
}

/** Aísla un componente cargado con `lazy()`: si no llega, el resto de la página sigue viva. */
export class LazyBoundary extends Component<
  LazyBoundaryProps,
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    console.error('[XPlay Anywhere Deals] No se pudo cargar una sección:', error);
  }

  render() {
    if (this.state.hasError) return this.props.failed;
    return <Suspense fallback={this.props.loading}>{this.props.children}</Suspense>;
  }
}
