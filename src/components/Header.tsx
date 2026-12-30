import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpDown,
  ChevronDown,
  Loader2,
  LogIn,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { EmberXDealsMark } from './BrandMarks';
import { useCuration } from '../contexts/CurationContext';
import { useUserLists } from '../contexts/UserListsContext';
import type { SortOption } from '../types/deals';

interface HeaderProps {
  searchQuery: string;
  onSearchChange: (value: string) => void;
  sortBy: SortOption;
  onSortChange: (value: SortOption) => void;
  totalCount: number;
  filteredCount: number;
  activeFilterCount: number;
  isDesktopSidebarOpen: boolean;
  onToggleDesktopSidebar: () => void;
  onOpenMobileSidebar: () => void;
  onOpenCreateList: () => void;
  onOpenAdminCuration: () => void;
}

export function Header({
  searchQuery,
  onSearchChange,
  sortBy,
  onSortChange,
  totalCount,
  filteredCount,
  activeFilterCount,
  isDesktopSidebarOpen,
  onToggleDesktopSidebar,
  onOpenMobileSidebar,
  onOpenCreateList,
  onOpenAdminCuration,
}: HeaderProps) {
  const { user, authReady, isSigningIn, signInWithGoogle, signOutUser, lists } =
    useUserLists();
  const { isAdmin, curationsList } = useCuration();
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setAvatarFailed(false);
  }, [user?.photoURL]);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAccountMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [accountMenuOpen]);

  const userInitial = (
    user?.displayName?.trim()?.[0] ||
    user?.email?.trim()?.[0] ||
    'U'
  ).toUpperCase();

  const firstName =
    user?.displayName?.trim().split(/\s+/)[0] ||
    user?.email?.split('@')[0] ||
    'Cuenta';

  return (
    <header className="sticky top-0 z-30 border-b border-[#38424A] bg-[#1B1B1E]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1920px] flex-wrap items-center gap-x-1.5 gap-y-2 px-2.5 py-2 sm:gap-x-3 sm:gap-y-2.5 sm:px-6 sm:py-2.5 lg:flex-nowrap lg:gap-x-4 lg:px-8">
        {/* Esquina superior izquierda: botón Filtros (solo ícono en móvil) */}
        <div className="order-1 flex shrink-0 items-center">
          <button
            type="button"
            onClick={onToggleDesktopSidebar}
            aria-expanded={isDesktopSidebarOpen}
            className="hidden h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-[#38424A] bg-[#2E363C] px-3 text-xs font-semibold text-[#F7F6F3] transition-colors hover:border-[#56626A] hover:bg-[#364047] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E0A27A] lg:inline-flex"
          >
            {isDesktopSidebarOpen ? (
              <>
                <PanelLeftClose
                  className="h-3.5 w-3.5 text-[#ACAFAF]"
                  aria-hidden="true"
                />
                <span>Ocultar filtros</span>
              </>
            ) : (
              <>
                <PanelLeftOpen
                  className="h-3.5 w-3.5 text-[#E0A27A]"
                  aria-hidden="true"
                />
                <span>Mostrar filtros</span>
                {activeFilterCount > 0 && (
                  <span className="rounded bg-[#46372F] px-1.5 py-0.5 text-[11px] font-semibold text-[#E0A27A] tabular-nums">
                    {activeFilterCount}
                  </span>
                )}
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenMobileSidebar}
            aria-label={
              activeFilterCount > 0
                ? `Abrir filtros (${activeFilterCount} activos)`
                : 'Abrir filtros'
            }
            title="Filtros"
            className="inline-flex h-8 min-w-8 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-[#38424A] bg-[#2E363C] px-2 text-[11px] font-semibold text-[#F7F6F3] transition-colors hover:border-[#56626A] hover:bg-[#364047] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E0A27A] sm:h-9 sm:gap-2 sm:px-3 sm:text-xs lg:hidden"
          >
            <SlidersHorizontal
              className="h-3.5 w-3.5 shrink-0 text-[#E0A27A]"
              aria-hidden="true"
            />
            <span className="hidden sm:inline">Filtros</span>
            {activeFilterCount > 0 && (
              <span className="rounded bg-[#46372F] px-1 py-0.5 text-[10px] font-semibold text-[#E0A27A] tabular-nums sm:px-1.5 sm:text-[11px]">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        {/* Cuenta de Google + Curación admin (junto a Filtros a la izquierda en móvil; a la derecha en sm+) */}
        <div className="order-2 mr-auto flex shrink-0 items-center gap-1.5 sm:mr-0 sm:ml-auto sm:gap-2.5 lg:order-3 lg:ml-0 lg:gap-3">
          {authReady && (
            <div ref={menuRef} className="relative">
              {user ? (
                <>
                  <button
                    type="button"
                    onClick={() => setAccountMenuOpen((prev) => !prev)}
                    aria-expanded={accountMenuOpen}
                    aria-label="Menú de cuenta de usuario"
                    title={user.displayName || user.email || 'Cuenta'}
                    className="inline-flex h-8 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-[#38424A] bg-[#2E363C] px-1.5 text-[11px] font-medium text-[#F7F6F3] transition-colors hover:border-[#56626A] hover:bg-[#364047] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E0A27A] sm:h-9 sm:gap-2 sm:pl-1.5 sm:pr-2.5 sm:text-xs"
                  >
                    {user.photoURL && !avatarFailed ? (
                      <img
                        src={user.photoURL}
                        alt={user.displayName || 'Avatar de usuario'}
                        referrerPolicy="no-referrer"
                        onError={() => setAvatarFailed(true)}
                        className="h-5 w-5 rounded-md object-cover sm:h-6 sm:w-6"
                      />
                    ) : (
                      <span className="flex h-5 w-5 items-center justify-center rounded-md bg-[#46372F] text-[10px] font-bold text-[#E0A27A] sm:h-6 sm:w-6 sm:text-[11px]">
                        {userInitial}
                      </span>
                    )}
                    <span className="hidden max-w-[100px] truncate sm:inline">
                      {firstName}
                    </span>
                    <ChevronDown
                      className="hidden h-3 w-3 text-[#9CA1A3] sm:block sm:h-3.5 sm:w-3.5"
                      aria-hidden="true"
                    />
                  </button>

                  {accountMenuOpen && (
                    <div className="absolute left-0 top-10 z-40 w-60 overflow-hidden rounded-xl border border-[#38424A] bg-[#242A2F] shadow-2xl sm:left-auto sm:right-0 sm:top-11">
                      <div className="border-b border-[#38424A] px-3.5 py-3">
                        <p className="truncate text-xs font-semibold text-[#F7F6F3]">
                          {user.displayName || 'Usuario'}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-[#9CA1A3]">
                          {user.email}
                        </p>
                        <p className="mt-1.5 text-[11px] text-[#E0A27A] tabular-nums">
                          {lists.length}{' '}
                          {lists.length === 1
                            ? 'lista activa'
                            : 'listas activas'}
                        </p>
                      </div>

                      <div className="p-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setAccountMenuOpen(false);
                            onOpenCreateList();
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#D7D6D3] transition-colors hover:bg-[#2E363C] hover:text-white"
                        >
                          <Plus
                            className="h-3.5 w-3.5 text-[#E0A27A]"
                            aria-hidden="true"
                          />
                          <span>Crear nueva lista</span>
                        </button>

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => {
                              setAccountMenuOpen(false);
                              onOpenAdminCuration();
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#E0A27A] transition-colors hover:bg-[#46372F]"
                          >
                            <ShieldCheck
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            <span>Panel de curación</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={async () => {
                            setAccountMenuOpen(false);
                            await signOutUser();
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#DF8E92] transition-colors hover:bg-[#2E2023]"
                        >
                          <LogOut
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          <span>Cerrar sesión</span>
                        </button>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  disabled={isSigningIn}
                  onClick={() => {
                    void signInWithGoogle();
                  }}
                  aria-label="Iniciar sesión con Google"
                  title="Iniciar sesión"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#38424A] bg-[#2E363C] p-0 text-[11px] font-semibold text-[#F7F6F3] transition-colors hover:border-[#56626A] hover:bg-[#364047] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E0A27A] sm:h-9 sm:w-auto sm:px-3 sm:text-xs"
                >
                  {isSigningIn ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#E0A27A]" />
                  ) : (
                    <LogIn
                      className="h-3.5 w-3.5 text-[#E0A27A]"
                      aria-hidden="true"
                    />
                  )}
                  <span className="hidden sm:inline">Iniciar sesión</span>
                </button>
              )}
            </div>
          )}

          {isAdmin && (
            <button
              type="button"
              onClick={onOpenAdminCuration}
              aria-label="Abrir administrador de curación Play Anywhere"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg border border-[#38424A] bg-[#46372F] p-0 text-[11px] font-semibold text-[#E0A27A] transition-colors hover:border-[#6B4B38] hover:bg-[#54433A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E0A27A] sm:h-9 sm:w-auto sm:gap-1.5 sm:px-2.5 sm:text-xs"
              title="Abrir administrador de curación Play Anywhere"
            >
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Curación</span>
              {curationsList.length > 0 && (
                <span className="hidden rounded bg-[#1B1B1E]/70 px-1.5 py-0.5 text-[10px] tabular-nums text-[#C8C9C7] sm:inline">
                  {curationsList.length}
                </span>
              )}
            </button>
          )}
        </div>

        {/* Esquina superior derecha: logo, nombre y qué ofrece */}
        <a
          href="#catalogo"
          className="order-3 flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E0A27A] sm:gap-2 lg:order-4"
        >
          <EmberXDealsMark className="h-8 w-8 shrink-0 sm:h-9 sm:w-9" />
          <span className="flex flex-col gap-1">
            <span className="font-brand text-[15px] uppercase leading-none tracking-[0.13em] text-[#F7F6F3] sm:text-lg">
              Ember<span className="text-[#E0A27A]">X</span>Deals
            </span>
            <span className="text-[9.5px] leading-none text-[#ACAFAF] sm:text-[11px]">
              Ofertas de Xbox Play Anywhere en México
            </span>
          </span>
        </a>

        {/* Fila 2 en móvil / Centro en escritorio: Buscador + contador + selector de orden */}
        <div className="order-4 flex w-full flex-nowrap items-center gap-1.5 sm:gap-2.5 lg:order-2 lg:w-auto lg:flex-1 lg:gap-4">
          <div className="min-w-0 flex-1 lg:max-w-lg">
            <label htmlFor="game-search-input" className="sr-only">
              Buscar juego por título o estudio
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9CA1A3] sm:left-3 sm:h-4 sm:w-4"
                aria-hidden="true"
              />
              <input
                id="game-search-input"
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Buscar título o estudio..."
                className="h-8 w-full rounded-lg border border-[#38424A] bg-[#2A3136] pl-8 pr-7 text-xs text-[#F7F6F3] placeholder-[#8F9598] transition-colors focus:border-[#E0A27A] focus:outline-none focus:ring-1 focus:ring-[#E0A27A] sm:h-9 sm:pl-9 sm:pr-8 sm:text-sm"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#ACAFAF] transition-colors hover:bg-[#38424A] hover:text-white sm:right-2"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <p className="hidden whitespace-nowrap text-xs text-[#ACAFAF] tabular-nums xl:block">
              <span className="font-semibold text-[#F7F6F3]">
                {filteredCount.toLocaleString('es-MX')}
              </span>{' '}
              de {totalCount.toLocaleString('es-MX')} juegos
            </p>

            <div className="flex items-center gap-1.5">
              <ArrowUpDown
                className="hidden h-3.5 w-3.5 shrink-0 text-[#9CA1A3] sm:block"
                aria-hidden="true"
              />
              <label htmlFor="sort-select" className="sr-only">
                Ordenar catálogo
              </label>
              <select
                id="sort-select"
                value={sortBy}
                onChange={(e) => onSortChange(e.target.value as SortOption)}
                className="h-8 rounded-lg border border-[#38424A] bg-[#2E363C] px-2 text-[11px] font-medium text-[#F7F6F3] transition-colors hover:border-[#56626A] focus:border-[#E0A27A] focus:outline-none focus:ring-1 focus:ring-[#E0A27A] sm:h-9 sm:px-2.5 sm:text-xs"
              >
                <option value="discount_desc">Mayor descuento</option>
                <option value="price_asc">Menor precio</option>
                <option value="title_asc">A–Z</option>
              </select>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
