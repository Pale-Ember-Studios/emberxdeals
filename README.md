# Xdeals

Catálogo de juegos **Xbox Play Anywhere** con precios de México (MXN): ofertas, mínimos históricos, Game Pass y compatibilidad con portátiles. La web está en [xdeals.oceiros.com](https://xdeals.oceiros.com).

## Cómo funciona

| Parte | Qué hace |
|---|---|
| `scripts/sync-xbox.mjs` | Cada día lee el catálogo de Xbox y guarda los precios en Supabase. Lo ejecuta GitHub Actions a las 6:00 a. m. (CDMX). |
| Supabase | Guarda juegos, precios e historial. La web solo puede leer. |
| `src/` | La web (React y Vite), publicada en Vercel. |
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

## Pruebas

| Comando | Qué revisa |
|---|---|
| `npm run lint` | Tipos de TypeScript |
| `npm test` | Precios, sync, respaldos, enlaces y búsqueda |
| `npm run test:rules` | Permisos de Firestore en un emulador local (requiere Java 21) |
| `npm run lint:rules` | Errores comunes en `firestore.rules` |
| `npm run build` | Que la web compile |

GitHub las ejecuta en cada pull request y en `main`.

## Tareas comunes

**Actualizar los precios a mano.** En GitHub, entra a Actions > «Sincronizar Precios Xbox MX» > Run workflow. Si termina en rojo, se actualizó menos del 90 % del catálogo y los demás juegos conservan su último precio confirmado.

**Crear la base de datos desde cero.** Ejecuta `supabase/schema.sql` en el SQL Editor de Supabase.

**Cambiar permisos de Firestore.** Edita `firestore.rules`, ejecuta `npm run test:rules` y publica el contenido en Firebase > Firestore Database > Reglas. Fusionar a `main` no las publica. Elige la base de datos indicada en `VITE_FIREBASE_DATABASE_ID`: el proyecto puede tener bases de otras apps.

**Cambiar la cuenta administradora.** Cambia el correo en `src/utils/admin.ts` y en `isAdmin()` de `firestore.rules`, y publica las reglas. Una prueba avisa si no coinciden.

**Actualizar dependencias.** Usa `bun update` y sube también `bun.lock`: la web y el sync instalan exactamente esas versiones.

## Enlaces para compartir

La dirección refleja la búsqueda, los filtros y el juego abierto, por ejemplo `/?oferta=1&precio=250` o `/?juego=9NBLGGH4NNS1`. Las listas personales nunca se incluyen. Los parámetros están en `src/utils/catalogUrl.ts`.
