import { lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  CheckCircle2,
  CloudOff,
  RotateCcw,
  SearchX,
  X,
} from 'lucide-react';
import { PaleEmberMark } from './components/BrandMarks';
import { LEGAL_URL, PRIVACY_URL } from './components/PrivacyNote';
import { CatalogToolbar } from './components/CatalogToolbar';
import { FilterSidebar, type CatalogCounts } from './components/FilterSidebar';
import { GameCard } from './components/GameCard';
import { GameDetailModal } from './components/GameDetailModal';
import { Header } from './components/Header';
import { LazyBoundary } from './components/LazyBoundary';
import { ListEditorModal } from './components/ListEditorModal';
import { PaginationBar } from './components/PaginationBar';
import { useCuration } from './contexts/CurationContext';
import { useUserLists } from './contexts/UserListsContext';
import { useCatalogUrl } from './hooks/useCatalogUrl';
import {
  fetchDeals,
  formatTimeAgo,
  isStalePrice,
} from './services/dataService';
import { matchesCurationFilter } from './types/curation';
import type { FilterState, GameDeal } from './types/deals';
import type { UserList } from './types/lists';
import {
  buildCatalogSearch,
  INITIAL_FILTERS,
  readCatalogFilters,
} from './utils/catalogUrl';
import { sanitizeProductId } from './utils/productId';
import { SHARE_MESSAGES, shareLink } from './utils/share';
import { normalizeSearchText } from './utils/text';

/** Solo lo usa la cuenta administradora, así que los visitantes no lo descargan. */
const AdminCurationPanel = lazy(() =>
  import('./components/AdminCurationPanel').then((module) => ({
    default: module.AdminCurationPanel,
  }))
);

const PAGE_SIZE = 60;
const SIDEBAR_STORAGE_KEY = 'emberxdeals_sidebar_open';

function getInitialSidebarState(): boolean {
  try {
    const saved = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
    if (saved === 'false') return false;
    if (saved === 'true') return true;
  } catch {
    // ignorar en entornos sin localStorage
  }
  return true;
}

function getEffectiveSortPrice(deal: GameDeal): number {
  if (
    deal.availabilityStatus === 'coming_soon' ||
    deal.availabilityStatus === 'bundle_only'
  ) {
    return Number.POSITIVE_INFINITY;
  }
  if (deal.availabilityStatus === 'free') return 0;
  if (deal.hasExclusiveGamePassDeal && deal.gamePassPrice !== null) {
    return Math.min(deal.currentPrice, deal.gamePassPrice);
  }
  return deal.currentPrice;
}

function CatalogSkeleton({ isSidebarOpen }: { isSidebarOpen: boolean }) {
  const gridClasses = isSidebarOpen
    ? 'grid grid-cols-2 gap-x-2.5 gap-y-4 sm:grid-cols-2 sm:gap-x-5 sm:gap-y-7 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5'
    : 'grid grid-cols-2 gap-x-2.5 gap-y-4 sm:grid-cols-2 sm:gap-x-5 sm:gap-y-7 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6';

  return (
    <div
      className={gridClasses}
      aria-label="Cargando catálogo Xbox Play Anywhere"
    >
      {Array.from({ length: 10 }).map((_, idx) => (
        <div
          key={idx}
          className="overflow-hidden rounded-xl bg-[#2A3138] shadow-card"
        >
          <div className="aspect-[16/10] w-full animate-pulse bg-[#2E363C] sm:aspect-[4/3]" />
          <div className="space-y-2 p-2 sm:space-y-3 sm:p-3.5">
            <div className="h-3.5 w-3/4 animate-pulse rounded bg-[#38424A] sm:h-4" />
            <div className="h-2.5 w-1/2 animate-pulse rounded bg-[#38424A]/70 sm:h-3" />
            <div className="flex items-center justify-between border-t border-[#38424A] pt-2.5 sm:pt-4">
              <div className="h-4 w-16 animate-pulse rounded bg-[#38424A] sm:h-5 sm:w-24" />
              <div className="h-2.5 w-10 animate-pulse rounded bg-[#38424A]/70 sm:h-3 sm:w-16" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export default function App() {
  const {
    user,
    lists,
    listIdToProductIds,
    ownedProductIds,
    authError,
    listsError,
    clearAuthError,
    createList,
    editList,
    removeList,
    toastMessage,
    showToast,
    dismissToast,
  } = useUserLists();

  const {
    curationsMap,
    curationsError,
    isAdmin,
    clearCurationsError,
  } = useCuration();

  const [deals, setDeals] = useState<GameDeal[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [filters, setFilters] = useState<FilterState>(() => ({
    ...INITIAL_FILTERS,
    ...readCatalogFilters(window.location.search),
  }));
  const { openProductId, openGame, closeGame } = useCatalogUrl(
    filters,
    setFilters
  );
  // Juego con el que se entró al sitio, para avisar si ya no está en el catálogo
  const linkedProductId = useRef(openProductId);
  const [currentPage, setCurrentPage] = useState(1);
  const [isDesktopSidebarOpen, setIsDesktopSidebarOpen] = useState<boolean>(
    getInitialSidebarState
  );
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [listEditorOpen, setListEditorOpen] = useState(false);
  const [editingList, setEditingList] = useState<UserList | null>(null);
  const [adminPanelOpen, setAdminPanelOpen] = useState(false);

  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);
    setLoadFailed(false);

    fetchDeals()
      .then((loadedDeals) => {
        if (isMounted) setDeals(loadedDeals);
      })
      .catch((err) => {
        console.error('[EmberXDeals] No se pudo cargar el catálogo:', err);
        if (isMounted) setLoadFailed(true);
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [loadAttempt]);

  const lastSyncedAt = useMemo(
    () =>
      deals.reduce<string | null>(
        (latest, deal) =>
          !latest || Date.parse(deal.updatedAt) > Date.parse(latest)
            ? deal.updatedAt
            : latest,
        null
      ),
    [deals]
  );

  // Limpiar filtros personales si el usuario cierra sesión o elimina la lista activa
  useEffect(() => {
    if (!user) {
      setFilters((prev) =>
        prev.selectedListId !== null || prev.hideOwned
          ? { ...prev, selectedListId: null, hideOwned: false }
          : prev
      );
      return;
    }
    if (
      filters.selectedListId &&
      lists.length > 0 &&
      !lists.some((l) => l.id === filters.selectedListId)
    ) {
      setFilters((prev) => ({ ...prev, selectedListId: null }));
    }
  }, [user, lists, filters.selectedListId]);

  const toggleDesktopSidebar = () => {
    setIsDesktopSidebarOpen((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // ignorar
      }
      return next;
    });
  };

  const updateFilter = <K extends keyof FilterState>(
    key: K,
    value: FilterState[K]
  ) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setCurrentPage(1);
  };

  const resetFilters = () => {
    setFilters(INITIAL_FILTERS);
    setCurrentPage(1);
  };

  const selectedList = useMemo(
    () =>
      filters.selectedListId
        ? lists.find((l) => l.id === filters.selectedListId) ?? null
        : null,
    [lists, filters.selectedListId]
  );

  // Catálogo público activo: excluye permanentemente juegos marcados como "excluded"
  const activeDeals = useMemo(() => {
    if (curationsMap.size === 0) return deals;
    return deals.filter((deal) => {
      const pid = sanitizeProductId(deal.storeProductId);
      return curationsMap.get(pid)?.status !== 'excluded';
    });
  }, [deals, curationsMap]);

  const selectedDeal = useMemo(
    () =>
      openProductId
        ? activeDeals.find(
            (deal) => sanitizeProductId(deal.storeProductId) === openProductId
          ) ?? null
        : null,
    [activeDeals, openProductId]
  );

  useEffect(() => {
    if (!openProductId || selectedDeal || isLoading || loadFailed) return;
    if (linkedProductId.current === openProductId) {
      showToast('Ese juego ya no está en el catálogo');
    }
    closeGame();
  }, [openProductId, selectedDeal, isLoading, loadFailed, closeGame, showToast]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.selectedListId) count++;
    if (filters.hideOwned) count++;
    if (filters.onlyOnSale) count++;
    if (filters.onlyGamePassDeals) count++;
    if (filters.onlyHistoricalLow) count++;
    if (filters.onlyGamePass) count++;
    if (filters.curationFilter !== 'all') count++;
    if (filters.hidePartialPlayAnywhere) count++;
    if (filters.handheldFilter !== 'all') count++;
    if (filters.maxPriceMxn !== null) count++;
    if (filters.availabilityFilter !== 'all') count++;
    return count;
  }, [filters]);

  const hasActiveFilters =
    activeFilterCount > 0 || filters.searchQuery.trim().length > 0;

  const counts = useMemo<CatalogCounts>(() => {
    let onSale = 0;
    let gamePassDeals = 0;
    let historicalLow = 0;
    let gamePass = 0;
    let ownedInCatalog = 0;

    let available = 0;
    let free = 0;
    let coming_soon = 0;
    let bundle_only = 0;

    let verified = 0;
    let playable = 0;
    let unsupported = 0;
    let unknown = 0;

    let curVerified = 0;
    let curPartial = 0;
    let curOnlyCrossBuy = 0;
    let curOnlyCrossSave = 0;
    let curNoSharedAchievements = 0;
    let curUnverified = 0;

    const catalogProductIds = new Set<string>();

    for (const deal of activeDeals) {
      const pid = sanitizeProductId(deal.storeProductId);
      catalogProductIds.add(pid);

      if (ownedProductIds.has(pid)) ownedInCatalog++;

      if (deal.bestDiscountPercent > 0) onSale++;
      if (deal.hasExclusiveGamePassDeal) gamePassDeals++;
      if (deal.isHistoricalLow || deal.isGamePassHistoricalLow) historicalLow++;
      if (deal.isGamePass) gamePass++;

      if (deal.availabilityStatus === 'available') available++;
      else if (deal.availabilityStatus === 'free') free++;
      else if (deal.availabilityStatus === 'coming_soon') coming_soon++;
      else if (deal.availabilityStatus === 'bundle_only') bundle_only++;

      if (deal.handheldCompatibility === 'verified') verified++;
      else if (deal.handheldCompatibility === 'playable') playable++;
      else if (deal.handheldCompatibility === 'unsupported') unsupported++;
      else unknown++;

      const cur = curationsMap.get(pid);
      if (!cur) {
        curUnverified++;
      } else if (cur.status === 'verified') {
        curVerified++;
      } else if (cur.status === 'partial') {
        curPartial++;
        if (cur.crossBuy && !cur.crossSave) curOnlyCrossBuy++;
        if (!cur.crossBuy && cur.crossSave) curOnlyCrossSave++;
        if (!cur.sharedAchievements) curNoSharedAchievements++;
      }
    }

    const listCounts: Record<string, number> = {};
    for (const list of lists) {
      const members = listIdToProductIds.get(list.id);
      if (!members) {
        listCounts[list.id] = 0;
        continue;
      }
      let matchCount = 0;
      for (const pid of members) {
        if (catalogProductIds.has(pid)) matchCount++;
      }
      listCounts[list.id] = matchCount;
    }

    return {
      total: activeDeals.length,
      onSale,
      gamePassDeals,
      historicalLow,
      gamePass,
      ownedInCatalog,
      listCounts,
      availability: {
        all: activeDeals.length,
        available,
        free,
        coming_soon,
        bundle_only,
      },
      handheld: {
        all: activeDeals.length,
        playableAny: verified + playable,
        verified,
        playable,
        unsupported,
        unknown,
      },
      curation: {
        all: activeDeals.length,
        verified: curVerified,
        partial: curPartial,
        onlyCrossBuy: curOnlyCrossBuy,
        onlyCrossSave: curOnlyCrossSave,
        noSharedAchievements: curNoSharedAchievements,
        unverified: curUnverified,
      },
    };
  }, [activeDeals, lists, listIdToProductIds, ownedProductIds, curationsMap]);

  const searchTexts = useMemo(
    () =>
      new Map(
        deals.map((deal) => [
          deal.listingId,
          `${normalizeSearchText(deal.title)}\n${normalizeSearchText(deal.publisher)}`,
        ])
      ),
    [deals]
  );

  const filteredDeals = useMemo(() => {
    const query = normalizeSearchText(filters.searchQuery);
    const activeListProducts = filters.selectedListId
      ? listIdToProductIds.get(filters.selectedListId) ?? new Set<string>()
      : null;

    const matching = activeDeals.filter((deal) => {
      const pid = sanitizeProductId(deal.storeProductId);
      const curation = curationsMap.get(pid);

      if (activeListProducts && !activeListProducts.has(pid)) {
        return false;
      }
      if (filters.hideOwned && ownedProductIds.has(pid)) {
        return false;
      }
      if (
        !matchesCurationFilter(
          curation,
          filters.curationFilter,
          filters.hidePartialPlayAnywhere
        )
      ) {
        return false;
      }

      if (query && !searchTexts.get(deal.listingId)?.includes(query)) {
        return false;
      }
      if (filters.onlyOnSale && deal.bestDiscountPercent <= 0) return false;
      if (filters.onlyGamePassDeals && !deal.hasExclusiveGamePassDeal) {
        return false;
      }
      if (
        filters.onlyHistoricalLow &&
        !deal.isHistoricalLow &&
        !deal.isGamePassHistoricalLow
      ) {
        return false;
      }
      if (filters.onlyGamePass && !deal.isGamePass) return false;

      if (
        filters.availabilityFilter !== 'all' &&
        deal.availabilityStatus !== filters.availabilityFilter
      ) {
        return false;
      }

      if (filters.maxPriceMxn !== null) {
        const effectivePrice = getEffectiveSortPrice(deal);
        if (
          !Number.isFinite(effectivePrice) ||
          effectivePrice > filters.maxPriceMxn
        ) {
          return false;
        }
      }

      if (filters.handheldFilter !== 'all') {
        if (filters.handheldFilter === 'playable_any') {
          if (
            deal.handheldCompatibility !== 'verified' &&
            deal.handheldCompatibility !== 'playable'
          ) {
            return false;
          }
        } else if (deal.handheldCompatibility !== filters.handheldFilter) {
          return false;
        }
      }

      return true;
    });

    return [...matching].sort((a, b) => {
      if (filters.sortBy === 'discount_desc') {
        if (b.bestDiscountPercent !== a.bestDiscountPercent) {
          return b.bestDiscountPercent - a.bestDiscountPercent;
        }
        return getEffectiveSortPrice(a) - getEffectiveSortPrice(b);
      }
      if (filters.sortBy === 'price_asc') {
        const priceDiff = getEffectiveSortPrice(a) - getEffectiveSortPrice(b);
        if (priceDiff !== 0) return priceDiff;
        return a.title.localeCompare(b.title, 'es-MX');
      }
      return a.title.localeCompare(b.title, 'es-MX');
    });
  }, [
    activeDeals,
    searchTexts,
    filters,
    listIdToProductIds,
    ownedProductIds,
    curationsMap,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredDeals.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedDeals = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredDeals.slice(start, start + PAGE_SIZE);
  }, [filteredDeals, safePage]);

  const handlePageChange = (nextPage: number) => {
    const clamped = Math.max(1, Math.min(totalPages, nextPage));
    setCurrentPage(clamped);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectDeal = useCallback(
    (deal: GameDeal) => openGame(sanitizeProductId(deal.storeProductId)),
    [openGame]
  );

  const share = async (title: string, search: string) => {
    const message = SHARE_MESSAGES[await shareLink(title, search)];
    if (message) showToast(message);
  };

  const openCreateListModal = () => {
    setEditingList(null);
    setListEditorOpen(true);
  };

  const openEditListModal = (list: UserList) => {
    setEditingList(list);
    setListEditorOpen(true);
  };

  const handleSaveList = async (payload: {
    name: string;
    description: string;
    accent: UserList['accent'];
    systemKind: UserList['systemKind'];
  }) => {
    if (editingList) {
      return editList(editingList.id, payload);
    }
    const createdId = await createList(payload);
    return createdId !== null;
  };

  const handleDeleteList = async (listId: string) => {
    const deleted = await removeList(listId);
    if (deleted && filters.selectedListId === listId) {
      updateFilter('selectedListId', null);
    }
    return deleted;
  };

  const catalogGridClasses = isDesktopSidebarOpen
    ? 'grid grid-cols-2 gap-x-2.5 gap-y-4 sm:grid-cols-2 sm:gap-x-5 sm:gap-y-7 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5'
    : 'grid grid-cols-2 gap-x-2.5 gap-y-4 sm:grid-cols-2 sm:gap-x-5 sm:gap-y-7 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6';

  const activeUserNotice =
    authError || listsError || (isAdmin ? curationsError : null);
  const isSelectedListEmpty =
    Boolean(selectedList) && (counts.listCounts[selectedList!.id] ?? 0) === 0;

  return (
    <div className="flex min-h-screen flex-col bg-[#161517] text-[#F7F6F3]">
      <Header
        searchQuery={filters.searchQuery}
        onSearchChange={(value) => updateFilter('searchQuery', value)}
        sortBy={filters.sortBy}
        onSortChange={(value) => updateFilter('sortBy', value)}
        totalCount={activeDeals.length}
        filteredCount={filteredDeals.length}
        activeFilterCount={activeFilterCount}
        isDesktopSidebarOpen={isDesktopSidebarOpen}
        onToggleDesktopSidebar={toggleDesktopSidebar}
        onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
        onOpenCreateList={openCreateListModal}
        onOpenAdminCuration={() => setAdminPanelOpen(true)}
      />

      {activeUserNotice && (
        <div className="border-b border-[#38424A] bg-[#2E2023]">
          <div className="mx-auto flex max-w-[1920px] items-center justify-between gap-3 px-4 py-2 text-xs text-[#DF8E92] sm:px-6 lg:px-8">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{activeUserNotice}</span>
            </div>
            {(authError || (isAdmin && curationsError)) && (
              <button
                type="button"
                onClick={() => {
                  if (authError) clearAuthError();
                  else clearCurationsError();
                }}
                aria-label="Cerrar aviso"
                className="rounded p-1 hover:bg-[#3A272B]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {lastSyncedAt && isStalePrice(lastSyncedAt) && (
        <div
          role="status"
          className="border-b border-[#3D3424] bg-[#2D271C] text-[#DFB76A]"
        >
          <div className="mx-auto flex max-w-[1920px] items-center gap-2 px-4 py-2 text-xs sm:px-6 lg:px-8">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Los precios se actualizaron por última vez{' '}
              {formatTimeAgo(lastSyncedAt)}. Confírmalos en Xbox Store antes de
              comprar.
            </span>
          </div>
        </div>
      )}

      <div className="mx-auto flex w-full max-w-[1920px] flex-1 items-start gap-4 px-2.5 py-3 sm:gap-6 sm:px-6 sm:py-5 lg:px-8">
        {/* Barra lateral izquierda colapsable (escritorio) + drawer móvil */}
        <FilterSidebar
          filters={filters}
          counts={counts}
          filteredCount={filteredDeals.length}
          hasActiveFilters={hasActiveFilters}
          isDesktopOpen={isDesktopSidebarOpen}
          isMobileOpen={isMobileSidebarOpen}
          onCloseMobile={() => setIsMobileSidebarOpen(false)}
          onUpdateFilter={updateFilter}
          onResetFilters={resetFilters}
          onOpenCreateList={openCreateListModal}
          onOpenEditList={openEditListModal}
        />

        {/* Contenido principal fluido */}
        <main id="catalogo" className="min-w-0 flex-1">
          {selectedList && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#2A3138] shadow-card px-4 py-3">
              <div className="min-w-0">
                <h1 className="truncate font-display text-base font-bold text-[#F7F6F3]">
                  {selectedList.name}
                </h1>
                {selectedList.description && (
                  <p className="mt-0.5 text-xs text-[#ACAFAF]">
                    {selectedList.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => openEditListModal(selectedList)}
                className="h-8 shrink-0 rounded-lg border border-[#38424A] bg-[#2E363C] px-3 text-xs font-medium text-[#D7D6D3] transition-colors hover:bg-[#38424A] hover:text-white"
              >
                Editar lista
              </button>
            </div>
          )}

          <CatalogToolbar
            filters={filters}
            selectedListName={selectedList?.name ?? null}
            onUpdateFilter={updateFilter}
            onResetFilters={resetFilters}
            onShare={() =>
              share('Ofertas Xbox Play Anywhere', buildCatalogSearch(filters))
            }
          />

          {isLoading ? (
            <CatalogSkeleton isSidebarOpen={isDesktopSidebarOpen} />
          ) : loadFailed ? (
            <div
              role="alert"
              className="flex flex-col items-center justify-center rounded-xl bg-[#2A3138] shadow-card px-6 py-16 text-center"
            >
              <CloudOff
                className="h-10 w-10 text-[#8F9598]"
                aria-hidden="true"
              />
              <h2 className="mt-4 font-display text-lg font-bold text-[#F7F6F3]">
                No pudimos cargar los precios
              </h2>
              <p className="mt-1.5 max-w-md text-sm text-[#ACAFAF]">
                El catálogo no responde en este momento. Intenta de nuevo en
                unos minutos.
              </p>
              <button
                type="button"
                onClick={() => setLoadAttempt((attempt) => attempt + 1)}
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#99592F] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#A9653A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E0A27A]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reintentar</span>
              </button>
            </div>
          ) : filteredDeals.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl bg-[#2A3138] shadow-card px-6 py-16 text-center">
              {isSelectedListEmpty ? (
                <>
                  <Bookmark
                    className="h-10 w-10 text-[#8F9598]"
                    aria-hidden="true"
                  />
                  <h2 className="mt-4 font-display text-lg font-bold text-[#F7F6F3]">
                    «{selectedList?.name}» aún no tiene juegos
                  </h2>
                  <p className="mt-1.5 max-w-md text-sm text-[#ACAFAF]">
                    Usa los botones rápidos en la base de cualquier tarjeta o
                    abre un juego para guardarlo aquí.
                  </p>
                  <button
                    type="button"
                    onClick={() => updateFilter('selectedListId', null)}
                    className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#99592F] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#A9653A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E0A27A]"
                  >
                    <span>Explorar todo el catálogo</span>
                  </button>
                </>
              ) : (
                <>
                  <SearchX
                    className="h-10 w-10 text-[#8F9598]"
                    aria-hidden="true"
                  />
                  <h2 className="mt-4 font-display text-lg font-bold text-[#F7F6F3]">
                    No encontramos juegos con esos filtros
                  </h2>
                  <p className="mt-1.5 max-w-md text-sm text-[#ACAFAF]">
                    Prueba quitar alguno de los filtros activos o ajustar el
                    precio máximo para explorar todo el catálogo de Xbox Play
                    Anywhere México.
                  </p>
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#99592F] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#A9653A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E0A27A]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Limpiar filtros</span>
                  </button>
                </>
              )}
            </div>
          ) : (
            <>
              <div className={catalogGridClasses}>
                {paginatedDeals.map((deal) => (
                  <GameCard
                    key={deal.listingId}
                    deal={deal}
                    onSelect={handleSelectDeal}
                  />
                ))}
              </div>

              <PaginationBar
                currentPage={safePage}
                totalPages={totalPages}
                totalItems={filteredDeals.length}
                pageSize={PAGE_SIZE}
                onPageChange={handlePageChange}
              />
            </>
          )}
        </main>
      </div>

      <footer className="border-t border-[#38424A] bg-[#161517]">
        <div className="mx-auto grid max-w-[1920px] gap-5 px-4 py-6 text-xs text-[#9CA1A3] sm:px-6 lg:grid-cols-[auto_1fr] lg:gap-12 lg:px-8">
          <div className="space-y-3">
            <a
              href="https://paleemberstudios.com"
              className="flex w-fit items-center gap-2 rounded-md text-[#D7D6D3] transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E0A27A]"
            >
              <PaleEmberMark className="h-7 w-7 shrink-0" />
              <span>
                Un proyecto de{' '}
                <span className="font-semibold text-[#F7F6F3]">
                  Pale Ember Studios
                </span>
              </span>
            </a>
            <nav aria-label="Avisos" className="flex flex-wrap gap-x-5 gap-y-2">
              <a
                href={PRIVACY_URL}
                className="rounded-sm text-[#D7D6D3] underline underline-offset-2 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E0A27A]"
              >
                Aviso de privacidad
              </a>
              <a
                href={LEGAL_URL}
                className="rounded-sm text-[#D7D6D3] underline underline-offset-2 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E0A27A]"
              >
                Aviso legal
              </a>
            </nav>
          </div>
          <div className="max-w-[75ch] space-y-2 leading-relaxed lg:justify-self-end">
            <p>
              EmberXDeals es un proyecto independiente. No está afiliado a
              Microsoft Corporation ni cuenta con su autorización, patrocinio o
              respaldo. Xbox y las demás marcas, así como las portadas de los
              juegos, pertenecen a sus respectivos titulares.
            </p>
            <p>
              Los precios son informativos y pueden cambiar. El precio válido es
              el que muestra la tienda oficial de Xbox al momento de comprar.
              {lastSyncedAt &&
                ` Última actualización: ${formatTimeAgo(lastSyncedAt)}.`}
            </p>
          </div>
        </div>
      </footer>

      <GameDetailModal
        deal={selectedDeal}
        onClose={closeGame}
        onShare={(deal) =>
          share(
            deal.title,
            buildCatalogSearch(
              INITIAL_FILTERS,
              sanitizeProductId(deal.storeProductId)
            )
          )
        }
      />

      <ListEditorModal
        isOpen={listEditorOpen}
        editingList={editingList}
        onClose={() => setListEditorOpen(false)}
        onSave={handleSaveList}
        onDelete={handleDeleteList}
      />

      {isAdmin && (
        <LazyBoundary
          loading={null}
          failed={
            adminPanelOpen && (
              <div
                role="alert"
                className="fixed bottom-5 left-5 z-50 rounded-xl border border-[#38424A] bg-[#2E2023] px-3.5 py-2.5 text-xs font-medium text-[#DF8E92] shadow-2xl"
              >
                No se pudo abrir el panel de curación. Recarga la página.
              </div>
            )
          }
        >
          <AdminCurationPanel
            isOpen={adminPanelOpen}
            onClose={() => setAdminPanelOpen(false)}
            allDeals={deals}
          />
        </LazyBoundary>
      )}

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 rounded-xl border border-[#38424A] bg-[#242A2F] px-3.5 py-2.5 text-xs font-medium text-[#F7F6F3] shadow-2xl"
        >
          <CheckCircle2
            className="h-4 w-4 shrink-0 text-[#E0A27A]"
            aria-hidden="true"
          />
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={dismissToast}
            aria-label="Cerrar notificación"
            className="ml-1 rounded p-0.5 text-[#9CA1A3] hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
