/**
 * Texto comparable para búsquedas: sin acentos, mayúsculas, símbolos de marca ni puntuación.
 * «Pokémon™» y «pokemon» quedan iguales; conserva letras de cualquier alfabeto.
 */
export function normalizeSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f™®©'’‘`´]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Igual que `slugify` en `scripts/sync-xbox.mjs`: el enlace a Xbox Store sale del título. */
export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}
