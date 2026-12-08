import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importer, exporter, migrer, etatVide } from '../src/lib/store.js';
import { categoriser, apprendre } from '../src/lib/categories.js';

const piege = '<img src=x onerror=alert(1)>';

test('une sauvegarde piégée est nettoyée champ par champ', () => {
  const e = importer(JSON.stringify({
    app: 'scorpion',
    version: piege,
    articles: [{ id: piege, nom: 'Pain', rayon: piege, qte: piege, pris: 'oui' }],
    operations: [
      { id: 'a', date: piege, montant: -10, libelle: 'x' },
      { id: 'b', date: '2026-12-05', heure: piege, montant: '-10', libelle: 'x' },
      { id: 'c', date: '2026-12-05', heure: piege, montant: -10, libelle: 'x', cat: piege },
    ],
    memoire: { regles: [{ mot: 'Djezzy', cat: piege }], appris: { abc: piege } },
    produitsPerso: { khobz: { fr: piege } },
  }));
  assert.equal(e.version, 1);
  assert.match(e.articles[0].id, /^[a-z0-9]+$/);
  assert.equal(e.articles[0].rayon, 'autre');
  assert.equal(e.articles[0].qte, null);
  assert.equal(e.articles[0].pris, false);
  assert.equal(e.operations.length, 1); // date invalide et montant texte écartés
  assert.equal(e.operations[0].heure, '');
  assert.equal(e.operations[0].cat, 'autres');
  assert.equal(e.memoire.regles[0].cat, 'autres');
  assert.equal(e.memoire.appris.abc, 'autres');
  assert.deepEqual(e.produitsPerso, {});
});

test('ni texte quelconque ni sauvegarde géante acceptés', () => {
  assert.throws(() => importer('bonjour'), /sauvegarde Scorpion/);
  assert.throws(() => importer(JSON.stringify({ app: 'autre' })), /sauvegarde Scorpion/);
  assert.throws(() => importer('x'.repeat(5_000_001)), /trop grande/);
});

test('aucune pollution de prototype par les clés', () => {
  const e = importer('{"app":"scorpion","historique":{"__proto__":{"n":1,"nom":"x"}},"memoire":{"appris":{"__proto__":"sante"}}}');
  assert.equal(({}).n, undefined);
  assert.equal(Object.getPrototypeOf(e.historique), null);
  assert.equal(categoriser({ libelle: 'constructor', montant: -1 }, e.memoire).cat, 'autres');
  const r = apprendre(e.memoire, { id: 'z', libelle: 'toString' }, 'sante', []);
  assert.equal(categoriser({ libelle: 'constructor', montant: -1 }, r.memoire).cat, 'autres');
});

test('aller-retour sauvegarde sans perte', () => {
  const e = etatVide();
  e.articles.push({ id: 'abc', cle: 'pain', nom: 'Pain', rayon: 'pain', qte: 2, pris: false, ajoute: 1 });
  e.operations.push({ id: 'x', date: '2026-12-05', heure: '14:32', libelle: 'Retrait', montant: -500, cat: 'especes', manuel: false });
  const r = importer(exporter(e));
  assert.equal(r.articles[0].nom, 'Pain');
  assert.equal(r.operations[0].montant, -500);
});

test('données locales abîmées : on repart à vide sans planter', () => {
  assert.deepEqual(migrer('n’importe quoi').articles, []);
  assert.deepEqual(migrer([1, 2]).operations, []);
});

test('un article emoji est gardé dans la liste et les suggestions', () => {
  const e = migrer({ articles: [{ id: 'a', nom: '😭' }, { id: 'b', nom: 'Pain' }], historique: { '😭': { n: 1, nom: '😭' } } });
  assert.deepEqual(e.articles.map((a) => a.nom), ['😭', 'Pain']);
  assert.deepEqual(Object.keys(e.historique), ['😭']);
});

test('règles : nombres et montants refusés, et purgés des anciennes données', async () => {
  const { motRegleValide } = await import('../src/lib/categories.js');
  for (const m of ['10000', '132', '1 500,00 DA', '2500 دج', '12.5', 'x']) assert.equal(motRegleValide(m), false, m);
  for (const m of ['Superette Amine', 'Djezzy', 'سونلغاز', 'Station 3 Naftal']) assert.equal(motRegleValide(m), true, m);
  const e = migrer({ memoire: { regles: [{ mot: '10000', cat: 'entrees' }, { mot: '132', cat: 'courses' }, { mot: 'Djezzy', cat: 'telephone' }] } });
  assert.deepEqual(e.memoire.regles.map((r) => r.mot), ['Djezzy']);
});

test('une sauvegarde reçue avec du texte autour (message transféré) est acceptée', () => {
  const s = exporter(etatVide());
  assert.equal(importer('﻿' + s).version, 1);
  assert.equal(importer('Ma sauvegarde Scorpion :\n' + s + '\nEnvoyé depuis mon téléphone').version, 1);
  assert.equal(importer('  \n' + s + '\n  ').version, 1);
  assert.throws(() => importer(''), /sauvegarde Scorpion/);
  assert.throws(() => importer('voici { pas du json }'), /sauvegarde Scorpion/);
});
