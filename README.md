# EmberXDeals

Catálogo de juegos **Xbox Play Anywhere** con precios de México (MXN): ofertas, mínimos históricos, Game Pass y compatibilidad con portátiles. La web está en [paleemberstudios.com/emberxdeals](https://paleemberstudios.com/emberxdeals/).

## Qué puedes hacer

- Ver qué juegos están en oferta, cuáles están en su mínimo histórico y cuáles tienen precio especial con Game Pass.
- Abrir un juego para ver la gráfica de su historial de precios y hace cuánto se revisó.
- Filtrar por precio, Game Pass, disponibilidad y compatibilidad con portátiles.
- Saber si Play Anywhere se cumple de verdad: compra, partidas guardadas y logros compartidos entre consola y PC.
- Marcar los juegos que ya tienes, guardar deseados y crear tus propias listas con tu cuenta de Google.
- Compartir un juego o una búsqueda con un enlace.

## Cómo funciona

| Parte | Qué hace |
|---|---|
| `scripts/sync-xbox.mjs` | Cada día lee el catálogo de Xbox y guarda los precios en Supabase. Lo ejecuta GitHub Actions, programado a las 6:17 a. m. (CDMX), aunque GitHub suele iniciarlo varias horas después. |
| Supabase | Guarda juegos, precios e historial. La web solo puede leer. |
| `src/` | La web (React y Vite), publicada en GitHub Pages. |
| Firebase | Inicio de sesión con Google, listas personales y curación del catálogo. |

La curación indica si Play Anywhere se cumple de verdad en cada juego. Solo la edita la cuenta administradora. Los visitantes leen una copia en un único documento para gastar poca cuota de Firestore.

## Trabajar en local

Necesitas Node.js 22 y [Bun](https://bun.sh) 1.4 o posterior.

```bash
bun install
```

```bash
cp .env.example .env
```

Completa `.env` (cada variable está explicada ahí) y abre la web en <http://localhost:3000>:

```bash
bun run dev
```

## Montar tu propia copia

Necesitas cuentas de Supabase, Firebase, GitHub y un servicio para publicar la web, como Vercel.

1. **Supabase.** Crea un proyecto y ejecuta `supabase/schema.sql` en el SQL Editor.
2. **Firebase.** Crea una aplicación web, activa el inicio de sesión con Google, agrega tu dominio a los autorizados y crea una base de datos de Firestore. Inicia sesión una vez, copia tu UID de Authentication > Users y ponlo en `src/utils/admin.ts` y en `isAdmin()` de `firestore.rules`, y publica esas reglas.
3. **GitHub.** Agrega los secretos `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` en Settings > Secrets and variables > Actions. En un fork, activa también los workflows en la pestaña Actions. Ejecuta el sync a mano la primera vez para llenar el catálogo.
4. **La web.** Publícala con las variables `VITE_*` de `.env.example`. Si va dentro de una carpeta del dominio, pon esa carpeta en `BASE_PATH` (por ejemplo, `/emberxdeals/`) y la dirección completa en `VITE_SITE_URL`. Nunca pongas ahí `SUPABASE_SERVICE_ROLE_KEY`: es la llave que permite modificar los precios.

## Pruebas

| Comando | Qué revisa |
|---|---|
| `npm run lint` | Tipos de TypeScript |
| `npm test` | Precios, sync, respaldos, enlaces y búsqueda |
| `npm run test:rules` | Permisos de Firestore en un emulador local (requiere Java 21) |
| `npm run lint:rules` | Errores comunes en `firestore.rules` |
| `npm run build` | Que la web compile |

GitHub las ejecuta en cada pull request y en `main`.

## Publicación

`.github/workflows/pages.yml` publica la web en `paleemberstudios.com/emberxdeals` con cada cambio en `main`, solo desde `Pale-Ember-Studios/emberxdeals`. Necesita:

- Settings > Pages > Source: **GitHub Actions**.
- Settings > Secrets and variables > Actions > **Variables**: las `VITE_*` que lista el workflow. Son públicas. `SUPABASE_SERVICE_ROLE_KEY` nunca va ahí, solo en Secrets.
- `paleemberstudios.com` en Firebase > Authentication > Settings > Dominios autorizados.

## Tareas comunes

**Actualizar los precios a mano.** En GitHub, entra a Actions > «Sincronizar Precios Xbox MX» > Run workflow. Si termina en rojo, se actualizó menos del 90 % del catálogo y los demás juegos conservan su último precio confirmado.

**Cambiar permisos de Firestore.** Edita `firestore.rules`, ejecuta `npm run test:rules` y publica el contenido en Firebase > Firestore Database > Reglas. Fusionar a `main` no las publica. Elige la base de datos indicada en `VITE_FIREBASE_DATABASE_ID`: el proyecto puede tener bases de otras apps.

**Cambiar la cuenta administradora.** Cambia el UID en `src/utils/admin.ts` y en `isAdmin()` de `firestore.rules`, y publica las reglas. Una prueba avisa si no coinciden.

**Actualizar dependencias.** Usa `bun update` y sube también `bun.lock`: la web y el sync instalan exactamente esas versiones.

## Enlaces para compartir

La dirección refleja la búsqueda, los filtros y el juego abierto, por ejemplo `/?oferta=1&precio=250` o `/?juego=9NBLGGH4NNS1`. Las listas personales nunca se incluyen. Los parámetros están en `src/utils/catalogUrl.ts`.

## Contribuciones

Es un proyecto personal y no se aceptan pull requests externos. Puedes hacer un fork y adaptarlo a tu gusto.

## Licencia

El código se publica bajo la [licencia MIT](LICENSE): puedes usarlo, modificarlo y distribuirlo si conservas el aviso de autoría.

La licencia no cubre las portadas, los nombres de los juegos ni las marcas, que pertenecen a sus dueños. Tampoco cubre el nombre ni los logotipos de EmberXDeals y Pale Ember Studios. EmberXDeals no está afiliado a Microsoft ni a Xbox. Los avisos de privacidad y legal están en `public/privacidad` y `public/legal`. Los precios pueden cambiar: confirma siempre el precio final en la tienda oficial.
