/**
 * Identificador (UID de Firebase) de la cuenta que puede curar el catálogo. No es secreto, y a
 * diferencia de un correo no dice de quién es. Debe ser el mismo que `isAdmin()` en
 * `firestore.rules`, que es quien de verdad autoriza los cambios: si difieren, el panel
 * aparecería sin poder guardar. `tests/admin.test.ts` comprueba que coincidan.
 */
export const ADMIN_UID = 'MwnZZ79o0lWzqdQRnHrzgOurq0z2';
