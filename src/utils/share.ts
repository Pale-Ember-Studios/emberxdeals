export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed';

/** En teléfonos abre el menú de compartir; en computadoras copia el enlace. */
export async function shareLink(
  title: string,
  search: string
): Promise<ShareResult> {
  const url = `${window.location.origin}${window.location.pathname}${search}`;
  const isTouch = window.matchMedia('(pointer: coarse)').matches;

  if (isTouch && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, url });
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return 'cancelled';
      }
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    return 'copied';
  } catch {
    return 'failed';
  }
}

export const SHARE_MESSAGES: Record<ShareResult, string | null> = {
  shared: null,
  cancelled: null,
  copied: 'Enlace copiado',
  failed: 'No se pudo copiar. Usa la dirección de tu navegador.',
};
