const RESIZABLE_HOST = /^store-images\.(s-)?microsoft\.com$/i;

/**
 * Pide la portada al ancho en que se muestra: las originales de Xbox llegan a 1920 px y una
 * página trae 60. Si la dirección no admite tamaños o ya trae opciones, queda igual.
 */
export function getSizedCoverUrl(src: string, width: number): string {
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return src;
  }
  if (!RESIZABLE_HOST.test(url.hostname) || url.search) return src;
  url.search = `?w=${width}&q=80&format=jpg`;
  return url.toString();
}
