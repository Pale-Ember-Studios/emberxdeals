import {
  initializeApp,
  type FirebaseApp,
  type FirebaseOptions,
} from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';

interface LocalFirebaseAppletConfig {
  projectId?: string;
  appId?: string;
  apiKey?: string;
  authDomain?: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  measurementId?: string;
}

// Carga opcional del archivo local (disponible en AI Studio y en desarrollo local).
// Usar import.meta.glob evita errores de compilación en Vercel cuando el JSON está en .gitignore.
const localConfigModules = import.meta.glob<{
  default: LocalFirebaseAppletConfig;
}>('../firebase-applet-config.json', { eager: true });

const localConfig: LocalFirebaseAppletConfig =
  Object.values(localConfigModules)[0]?.default ?? {};

function cleanValue(raw: string | undefined): string {
  if (!raw) return '';
  return raw.trim().replace(/^["']+|["']+$/g, '').trim();
}

function resolveConfigValue(
  envValue: string | undefined,
  fallbackValue: string | undefined
): string {
  const cleanedEnv = cleanValue(envValue);
  if (cleanedEnv) return cleanedEnv;
  return cleanValue(fallbackValue);
}

const firebaseConfig: FirebaseOptions = {
  apiKey: resolveConfigValue(
    import.meta.env.VITE_FIREBASE_API_KEY,
    localConfig.apiKey
  ),
  authDomain: resolveConfigValue(
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    localConfig.authDomain
  ),
  projectId: resolveConfigValue(
    import.meta.env.VITE_FIREBASE_PROJECT_ID,
    localConfig.projectId
  ),
  storageBucket: resolveConfigValue(
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    localConfig.storageBucket
  ),
  messagingSenderId: resolveConfigValue(
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    localConfig.messagingSenderId
  ),
  appId: resolveConfigValue(
    import.meta.env.VITE_FIREBASE_APP_ID,
    localConfig.appId
  ),
};

const envProjectId = cleanValue(import.meta.env.VITE_FIREBASE_PROJECT_ID);
const envDatabaseId = cleanValue(import.meta.env.VITE_FIREBASE_DATABASE_ID);
const usingCustomEnvProject =
  Boolean(envProjectId) && envProjectId !== cleanValue(localConfig.projectId);

const rawDatabaseId =
  envDatabaseId ||
  (usingCustomEnvProject ? '' : cleanValue(localConfig.firestoreDatabaseId));

const normalizedDbId = rawDatabaseId.toLowerCase();
/** Vacío cuando el proyecto usa la base de datos predeterminada. */
export const firestoreDatabaseId =
  rawDatabaseId &&
  normalizedDbId !== 'default' &&
  normalizedDbId !== '(default)'
    ? rawDatabaseId
    : '';

export const missingFirebaseVars: string[] = [];
if (!firebaseConfig.apiKey) missingFirebaseVars.push('VITE_FIREBASE_API_KEY');
if (!firebaseConfig.authDomain) {
  missingFirebaseVars.push('VITE_FIREBASE_AUTH_DOMAIN');
}
if (!firebaseConfig.projectId) {
  missingFirebaseVars.push('VITE_FIREBASE_PROJECT_ID');
}
if (!firebaseConfig.appId) missingFirebaseVars.push('VITE_FIREBASE_APP_ID');

let resolvedApp: FirebaseApp | null = null;
let resolvedAuth: Auth | null = null;
let initError: string | null = null;

if (missingFirebaseVars.length === 0) {
  try {
    const app = initializeApp(firebaseConfig);
    resolvedAuth = getAuth(app);
    resolvedApp = app;
  } catch (error) {
    initError =
      error instanceof Error
        ? error.message
        : 'Error al inicializar Firebase.';
    console.error('[XPlay Anywhere Deals] Error inicializando Firebase:', error);
  }
} else {
  initError = `Faltan variables de entorno de Firebase: ${missingFirebaseVars.join(', ')}`;
  console.warn('[XPlay Anywhere Deals]', initError);
}

export const firebaseApp: FirebaseApp | null = resolvedApp;
export const auth: Auth | null = resolvedAuth;
export const isFirebaseConfigured = Boolean(resolvedApp && resolvedAuth);
export const firebaseInitError: string | null = initError;

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
