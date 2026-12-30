/**
 * Cuenta de Google que puede curar el catálogo. Debe ser la misma que `isAdmin()` en
 * `firestore.rules`, que es quien de verdad autoriza los cambios: si difieren, el panel
 * aparecería sin poder guardar. `tests/admin.test.ts` comprueba que coincidan.
 */
export const ADMIN_EMAIL = 'theneonspartan@gmail.com';
