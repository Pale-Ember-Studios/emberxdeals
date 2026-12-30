/**
 * Pruebas de `firestore.rules` contra el emulador de Firebase: `npm run test:rules`.
 *
 * Cada ataque de `security_spec.md` parte de una operación que sí está permitida y cambia una
 * sola cosa, así que un rechazo se debe a esa regla y no a un dato que faltaba.
 */
import { after, before, beforeEach, describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import { ADMIN_UID } from './src/utils/admin';

const PAST = Timestamp.fromMillis(Date.UTC(2020, 0, 1));
const GAME = '9NBLGGH4NNS1';
const SNAPSHOT = 'catalogSnapshots/playAnywhere';

let env: RulesTestEnvironment;
let ana: Firestore;
let anaUnverified: Firestore;
let beto: Firestore;
let admin: Firestore;
let adminUnverified: Firestore;
let visitor: Firestore;

type Fields = Record<string, unknown>;

const profile = (changes: Fields = {}) => ({
  uid: 'ana',
  defaultListsSeeded: true,
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
  ...changes,
});

const list = (id: string, changes: Fields = {}) => ({
  id,
  ownerId: 'ana',
  name: 'Saga Metro',
  description: '',
  systemKind: 'custom',
  accent: 'blue',
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
  ...changes,
});

const item = (changes: Fields = {}) => ({
  ownerId: 'ana',
  listId: 'owned',
  productId: GAME,
  title: 'Metro Exodus',
  addedAt: serverTimestamp(),
  ...changes,
});

/** Como lo guardaban las versiones anteriores. */
const oldProfile = () =>
  profile({ displayName: 'Ana', email: 'ana@example.com', photoURL: '' });

const curation = (changes: Fields = {}) => ({
  productId: GAME,
  titleSnapshot: 'Metro Exodus',
  status: 'partial',
  crossBuy: true,
  crossSave: false,
  sharedAchievements: false,
  note: '',
  updatedByUid: ADMIN_UID,
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
  ...changes,
});

const snapshot = (changes: Fields = {}) => ({
  schemaVersion: 1,
  count: 0,
  payload: '[]',
  updatedAt: serverTimestamp(),
  ...changes,
});

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-emberxdeals',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
  const as = (uid: string, email: string, verified = true) =>
    env
      .authenticatedContext(uid, { email, email_verified: verified })
      .firestore() as unknown as Firestore;
  ana = as('ana', 'ana@example.com');
  anaUnverified = as('ana', 'ana@example.com', false);
  beto = as('beto', 'beto@example.com');
  admin = as(ADMIN_UID, 'admin@example.com');
  adminUnverified = as(ADMIN_UID, 'admin@example.com', false);
  visitor = env.unauthenticatedContext().firestore() as unknown as Firestore;
});

after(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore() as unknown as Firestore;
    await setDoc(doc(db, 'users/ana'), profile());
    await setDoc(doc(db, 'users/ana/lists/owned'), list('owned'));
    await setDoc(doc(db, `users/ana/listItems/owned__${GAME}`), item());
    await setDoc(doc(db, `catalogCurations/${GAME}`), curation());
    await setDoc(doc(db, SNAPSHOT), snapshot());
  });
});

describe('perfil', () => {
  it('su dueña lo lee', async () => {
    await assertSucceeds(getDoc(doc(ana, 'users/ana')));
  });

  it('nadie puede guardar nombre, correo ni foto', async () => {
    for (const field of ['displayName', 'email', 'photoURL']) {
      await assertFails(
        updateDoc(doc(ana, 'users/ana'), {
          [field]: 'ana@example.com',
          updatedAt: serverTimestamp(),
        })
      );
    }
    await assertFails(
      setDoc(doc(beto, 'users/beto'), { ...oldProfile(), uid: 'beto' })
    );
  });

  it('su dueña puede borrar los que guardó una versión anterior', async () => {
    await env.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore() as unknown as Firestore;
      await setDoc(doc(db, 'users/ana'), oldProfile());
    });
    await assertSucceeds(
      updateDoc(doc(ana, 'users/ana'), {
        displayName: deleteField(),
        email: deleteField(),
        photoURL: deleteField(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('una cuenta nueva crea su perfil y sus listas iniciales juntos', async () => {
    const batch = writeBatch(beto);
    const own = { ownerId: 'beto' };
    batch.set(
      doc(beto, 'users/beto'),
      profile({ uid: 'beto' })
    );
    batch.set(
      doc(beto, 'users/beto/lists/owned'),
      list('owned', { ...own, systemKind: 'owned' })
    );
    batch.set(
      doc(beto, 'users/beto/lists/wishlist'),
      list('wishlist', { ...own, systemKind: 'wishlist' })
    );
    await assertSucceeds(batch.commit());
  });

  it('1. otra persona no puede leerlo', () =>
    assertFails(getDoc(doc(beto, 'users/ana'))));

  it('2. nadie puede listar las cuentas', () =>
    assertFails(getDocs(collection(ana, 'users'))));

  it('12. las listas iniciales no se pueden volver a marcar como pendientes', () =>
    assertFails(
      updateDoc(doc(ana, 'users/ana'), {
        defaultListsSeeded: false,
        updatedAt: serverTimestamp(),
      })
    ));
});

describe('listas', () => {
  const create = (db: Firestore, changes: Fields = {}, id = 'nueva') =>
    setDoc(doc(db, `users/ana/lists/${id}`), list(id, changes));
  const update = (db: Firestore, changes: Fields) =>
    updateDoc(doc(db, 'users/ana/lists/owned'), {
      updatedAt: serverTimestamp(),
      ...changes,
    });

  it('su dueña las crea, consulta, edita y borra', async () => {
    await assertSucceeds(create(ana));
    await assertSucceeds(update(ana, { name: 'Resident Evil', accent: 'rose' }));
    await assertSucceeds(
      getDocs(
        query(collection(ana, 'users/ana/lists'), where('ownerId', '==', 'ana'))
      )
    );
    await assertSucceeds(deleteDoc(doc(ana, 'users/ana/lists/owned')));
  });

  it('otra persona no puede leerlas, crearlas ni borrarlas', async () => {
    await assertFails(getDoc(doc(beto, 'users/ana/lists/owned')));
    await assertFails(create(beto));
    await assertFails(deleteDoc(doc(beto, 'users/ana/lists/owned')));
  });

  it('3. un correo sin verificar no puede escribir', () =>
    assertFails(create(anaUnverified)));
  it('4. no acepta campos adicionales', () =>
    assertFails(create(ana, { isAdmin: true })));
  it('5. no acepta otro dueño', () =>
    assertFails(create(ana, { ownerId: 'beto' })));
  it('6. no acepta fechas falsas', () =>
    assertFails(create(ana, { createdAt: PAST })));
  it('7. el dueño y la fecha de creación no cambian', async () => {
    await assertFails(update(ana, { ownerId: 'beto' }));
    await assertFails(update(ana, { createdAt: PAST }));
  });
  it('8. el nombre tiene un máximo de 60 caracteres', async () => {
    await assertSucceeds(update(ana, { name: 'X'.repeat(60) }));
    await assertFails(update(ana, { name: 'X'.repeat(61) }));
  });
  it('9. no acepta colores ni tipos desconocidos', async () => {
    await assertFails(create(ana, { accent: 'neon-pink' }));
    await assertFails(create(ana, { systemKind: 'admin' }));
  });
});

describe('juegos en listas', () => {
  const add = (id: string, changes: Fields = {}) =>
    setDoc(doc(ana, `users/ana/listItems/${id}`), item(changes));

  it('su dueña los agrega y los quita', async () => {
    await assertSucceeds(add('owned__9OTRO', { productId: '9OTRO' }));
    await assertSucceeds(
      deleteDoc(doc(ana, `users/ana/listItems/owned__${GAME}`))
    );
  });

  it('se puede crear una lista con su primer juego', async () => {
    const batch = writeBatch(ana);
    batch.set(doc(ana, 'users/ana/lists/nueva'), list('nueva'));
    batch.set(
      doc(ana, `users/ana/listItems/nueva__${GAME}`),
      item({ listId: 'nueva' })
    );
    await assertSucceeds(batch.commit());
  });

  it('10. la lista debe existir', () =>
    assertFails(add(`fantasma__${GAME}`, { listId: 'fantasma' })));
  it('11. el identificador debe corresponder a la lista y al juego', () =>
    assertFails(add('owned__DISTINTO', { productId: '9OTRO' })));
});

describe('curación del catálogo', () => {
  const path = (id = '9NUEVO') => `catalogCurations/${id}`;
  const create = (db: Firestore, changes: Fields = {}) =>
    setDoc(doc(db, path()), curation({ productId: '9NUEVO', ...changes }));

  it('cualquiera la lee y solo la cuenta administradora la edita', async () => {
    await assertSucceeds(getDocs(collection(visitor, 'catalogCurations')));
    await assertSucceeds(create(admin));
    await assertSucceeds(
      updateDoc(doc(admin, path(GAME)), {
        note: 'Revisado',
        updatedAt: serverTimestamp(),
      })
    );
    await assertSucceeds(deleteDoc(doc(admin, path(GAME))));
  });

  it('13. nadie más puede crearla, editarla ni borrarla', async () => {
    await assertFails(create(beto, { updatedByUid: 'beto' }));
    await assertFails(create(visitor));
    await assertFails(create(adminUnverified));
    await assertFails(
      updateDoc(doc(beto, path(GAME)), {
        note: 'x',
        updatedByUid: 'beto',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(deleteDoc(doc(beto, path(GAME))));
  });

  it('14. el estado debe corresponder a lo comprobado', async () => {
    await assertFails(create(admin, { status: 'verified' }));
    await assertFails(create(admin, { status: 'excluded' }));
  });

  it('15. limita la nota a 240 caracteres y no acepta campos adicionales', async () => {
    await assertSucceeds(create(admin, { note: 'x'.repeat(240) }));
    await assertFails(
      updateDoc(doc(admin, path()), {
        note: 'x'.repeat(241),
        updatedAt: serverTimestamp(),
      })
    );
    await env.clearFirestore();
    await assertFails(create(admin, { adminEmail: 'x@example.com' }));
  });
});

describe('copia pública de la curación', () => {
  const save = (db: Firestore, changes: Fields = {}, path = SNAPSHOT) =>
    setDoc(doc(db, path), snapshot(changes));

  it('cualquiera la lee, aunque todavía no exista', async () => {
    await assertSucceeds(getDoc(doc(visitor, SNAPSHOT)));
    await env.clearFirestore();
    await assertSucceeds(getDoc(doc(visitor, SNAPSHOT)));
  });

  it('la cuenta administradora la crea y la reemplaza', async () => {
    await assertSucceeds(save(admin, { count: 3 }));
    await env.clearFirestore();
    await assertSucceeds(save(admin));
  });

  it('16. nadie más puede escribirla ni listarla', async () => {
    await assertFails(save(visitor));
    await assertFails(save(beto));
    await assertFails(save(adminUnverified));
    await assertFails(deleteDoc(doc(beto, SNAPSHOT)));
    await assertFails(getDocs(collection(visitor, 'catalogSnapshots')));
  });

  it('17. solo admite un documento, con su formato y tamaño', async () => {
    await assertFails(save(admin, {}, 'catalogSnapshots/otro'));
    await assertFails(getDoc(doc(visitor, 'catalogSnapshots/otro')));
    await assertFails(save(admin, { extra: 1 }));
    await assertFails(save(admin, { updatedAt: PAST }));
    await assertFails(save(admin, { payload: [] }));
    await assertSucceeds(save(admin, { payload: 'a'.repeat(1_000_000) }));
    await assertFails(save(admin, { payload: 'a'.repeat(1_000_001) }));
  });
});
