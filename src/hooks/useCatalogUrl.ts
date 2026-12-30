import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import type { FilterState } from '../types/deals';
import {
  buildCatalogSearch,
  readCatalogFilters,
  readOpenProductId,
} from '../utils/catalogUrl';

/** Safari limita cuántas veces por segundo se puede cambiar la dirección. */
const URL_SYNC_DELAY_MS = 250;

interface CatalogHistoryState {
  openedFromCatalog?: boolean;
}

function catalogUrl(filters: FilterState, openProductId: string | null): string {
  const { pathname, search, hash } = window.location;
  return `${pathname}${buildCatalogSearch(filters, openProductId, search)}${hash}`;
}

function replaceUrl(filters: FilterState, openProductId: string | null) {
  window.history.replaceState(
    window.history.state,
    '',
    catalogUrl(filters, openProductId)
  );
}

/**
 * Mantiene la dirección de la página al día con los filtros y el juego abierto, para que se
 * pueda compartir o recargar. Abrir un juego agrega un paso al historial: el botón Atrás
 * cierra el detalle en vez de salir del sitio.
 */
export function useCatalogUrl(
  filters: FilterState,
  setFilters: Dispatch<SetStateAction<FilterState>>
) {
  const [openProductId, setOpenProductId] = useState<string | null>(() =>
    readOpenProductId(window.location.search)
  );
  const latest = useRef({ filters, openProductId });
  latest.current = { filters, openProductId };

  useEffect(() => {
    const timer = window.setTimeout(
      () => replaceUrl(filters, openProductId),
      URL_SYNC_DELAY_MS
    );
    return () => window.clearTimeout(timer);
  }, [filters, openProductId]);

  useEffect(() => {
    const handlePopState = () => {
      const { search } = window.location;
      setOpenProductId(readOpenProductId(search));
      setFilters((prev) => {
        const next = { ...prev, ...readCatalogFilters(search) };
        return buildCatalogSearch(prev) === buildCatalogSearch(next)
          ? prev
          : next;
      });
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [setFilters]);

  const openGame = useCallback((productId: string) => {
    const { filters: current } = latest.current;
    replaceUrl(current, null);
    const state: CatalogHistoryState = { openedFromCatalog: true };
    window.history.pushState(state, '', catalogUrl(current, productId));
    setOpenProductId(productId);
  }, []);

  const closeGame = useCallback(() => {
    if (!latest.current.openProductId) return;
    latest.current.openProductId = null;
    setOpenProductId(null);
    const state = window.history.state as CatalogHistoryState | null;
    if (state?.openedFromCatalog) window.history.back();
    else replaceUrl(latest.current.filters, null);
  }, []);

  return { openProductId, openGame, closeGame };
}
