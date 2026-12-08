import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TAILLES, TAILLE_DEFAUT, CLE_TAILLE, lireTaille, choisirTaille } from '../src/lib/affichage.js';
import { readFileSync } from 'node:fs';

const memoire = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), m }; };

test('taille par défaut plus grande qu’avant (16 px) et trois choix croissants', () => {
  assert.equal(lireTaille(memoire()), TAILLE_DEFAUT);
  assert.ok(TAILLES[TAILLE_DEFAUT].px > 16);
  const px = Object.values(TAILLES).map((t) => t.px);
  assert.deepEqual(px, [...px].sort((a, b) => a - b));
  assert.equal(px.length, 3);
});

test('le choix est mémorisé sur le téléphone', () => {
  const s = memoire();
  assert.equal(choisirTaille(s, 'tres-grande'), 'tres-grande');
  assert.equal(s.m.get(CLE_TAILLE), 'tres-grande');
  assert.equal(lireTaille(s), 'tres-grande');
});

test('une valeur inconnue ou piégée est ignorée', () => {
  const s = memoire({ [CLE_TAILLE]: '<img src=x>' });
  assert.equal(lireTaille(s), TAILLE_DEFAUT);
  assert.equal(choisirTaille(s, 'enorme'), TAILLE_DEFAUT);
  assert.equal(choisirTaille(s, '__proto__'), TAILLE_DEFAUT);
  assert.equal(s.m.get(CLE_TAILLE), '<img src=x>'); // rien d'écrit
});

test('stockage en panne : pas d’erreur, taille par défaut', () => {
  const casse = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };
  assert.equal(lireTaille(casse), TAILLE_DEFAUT);
  assert.equal(choisirTaille(casse, 'grande'), 'grande');
});

test('chaque taille a sa règle dans le style', () => {
  const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
  assert.match(css, new RegExp(`font-size: ${TAILLES[TAILLE_DEFAUT].px}px`));
  for (const [id, t] of Object.entries(TAILLES)) if (id !== TAILLE_DEFAUT) assert.match(css, new RegExp(`data-taille="${id}"\\] \\{ font-size: ${t.px}px`));
});
