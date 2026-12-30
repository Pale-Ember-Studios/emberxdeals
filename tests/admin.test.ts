import { it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ADMIN_EMAIL } from '../src/utils/admin';

it('la web y firestore.rules reconocen a la misma cuenta administradora', () => {
  const rules = readFileSync(
    new URL('../firestore.rules', import.meta.url),
    'utf8'
  );
  const match = rules.match(/token\.email\.lower\(\) == '([^']+)'/);
  assert.equal(match?.[1], ADMIN_EMAIL);
});
