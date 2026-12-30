import { useEffect, useRef } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/** Ventanas abiertas, de abajo hacia arriba: solo la última responde al teclado. */
const openDialogs: HTMLElement[] = [];

/**
 * Comportamiento de teclado de una ventana: recibe el foco al abrir, no lo deja salir con
 * Tab, se cierra con Escape y devuelve el foco a donde estaba. También detiene el
 * desplazamiento de la página. El panel necesita `ref` y `tabIndex={-1}`; con
 * `data-autofocus` se elige qué campo recibe el foco inicial.
 */
export function useDialog<T extends HTMLElement>(
  isOpen: boolean,
  onClose: () => void
) {
  const panelRef = useRef<T>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const panel = panelRef.current;
    if (!isOpen || !panel) return;

    const previousFocus = document.activeElement;
    document.body.style.overflow = 'hidden';
    openDialogs.push(panel);
    (panel.querySelector<HTMLElement>('[data-autofocus]') ?? panel).focus({
      preventScroll: true,
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || openDialogs.at(-1) !== panel) return;

      if (event.key === 'Escape') {
        // Evita que el mismo Escape cierre también la ventana de abajo
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;

      const focusable = Array.from(
        panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      ).filter((element) => element.getClientRects().length > 0);
      const active = document.activeElement;
      const edge = event.shiftKey ? focusable[0] : focusable.at(-1);
      if (active !== edge && active !== panel && panel.contains(active)) return;
      if (active === panel && !event.shiftKey && focusable.length > 0) return;

      event.preventDefault();
      (event.shiftKey ? focusable.at(-1) : focusable[0])?.focus();
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      openDialogs.splice(openDialogs.indexOf(panel), 1);
      if (openDialogs.length === 0) document.body.style.overflow = '';
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, [isOpen]);

  return panelRef;
}
