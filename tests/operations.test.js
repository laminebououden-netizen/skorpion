import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lireOperations, lireMontant } from '../src/lib/operations.js';
import { categoriser, apprendre, resumeParCategorie } from '../src/lib/categories.js';

const court = (t) => lireOperations(t).operations.map((o) => [o.date, o.heure, o.libelle, o.montant]);

test('montants écrits de plusieurs façons', () => {
  assert.equal(lireMontant('2 500,00'), 2500);
  assert.equal(lireMontant('2.500,00'), 2500);
  assert.equal(lireMontant('2,500.00'), 2500);
  assert.equal(lireMontant('1500.00'), 1500);
  assert.equal(lireMontant('12 345.67'), 12345.67);
  assert.equal(lireMontant('١٠٠٠٠'), 10000);
});

test('historique BaridiMob en blocs (libellé, date, montant)', () => {
  assert.deepEqual(court('Paiement TPE\n05/12/2026 14:32\n-2 500,00 DA\nRetrait GAB\n04/12/2026 09:10\n-10 000,00 DA\nVersement\n01/12/2026\n+45 000,00 DA'), [
    ['2026-12-05', '14:32', 'Paiement TPE', -2500],
    ['2026-12-04', '09:10', 'Retrait GAB', -10000],
    ['2026-12-01', '', 'Versement', 45000],
  ]);
});

test('une opération par ligne, sans devise', () => {
  assert.deepEqual(court('05/12/2026 Paiement Internet SONELGAZ -3 450,00\n06/12/2026 Achat TPE SUPERETTE EL BARAKA -1 280,50\n07/12/2026 Virement reçu CCP 0012345 +12 000,00'), [
    ['2026-12-05', '', 'Paiement Internet SONELGAZ', -3450],
    ['2026-12-06', '', 'Achat TPE SUPERETTE EL BARAKA', -1280.5],
    ['2026-12-07', '', 'Virement reçu CCP 0012345', 12000],
  ]);
});

test('texte de SMS : le solde n’est pas pris pour le montant', () => {
  assert.deepEqual(court('Algerie Poste: Paiement de 1500.00 DA effectue le 05-12-2026 a 14:32 chez Djezzy. Solde: 12 345.67 DA\nAlgerie Poste: Retrait de 5000.00 DA effectue le 06-12-2026 a 10:05. Solde: 7 345.67 DA'), [
    ['2026-12-05', '14:32', 'Paiement · Djezzy', -1500],
    ['2026-12-06', '10:05', 'Retrait', -5000],
  ]);
});

test('SMS en arabe avec chiffres arabes', () => {
  assert.deepEqual(court('عملية سحب ١٠٠٠٠ دج بتاريخ ٢٠٢٦/١٢/٠٣ الرصيد ٥٠٠٠ دج'), [['2026-12-03', '', 'عملية سحب', -10000]]);
});

test('date avec le mois en lettres', () => {
  assert.deepEqual(court('3 déc. 2026 Paiement Yassir -650,00 DA'), [['2026-12-03', '', 'Paiement Yassir', -650]]);
});

test('le même collage deux fois donne les mêmes identifiants ; deux opérations identiques restent deux', () => {
  const t = '05/12/2026 Café -100,00\n05/12/2026 Café -100,00';
  const a = lireOperations(t).operations.map((o) => o.id);
  const b = lireOperations(t).operations.map((o) => o.id);
  assert.equal(new Set(a).size, 2);
  assert.deepEqual(a, b);
});

test('passage sans date ni montant signalé, pas inventé', () => {
  const r = lireOperations('Bonjour, voici mes opérations');
  assert.equal(r.operations.length, 0);
  assert.equal(r.ignorees.length, 1);
});

test('catégories intégrées', () => {
  const cat = (libelle, montant = -1) => categoriser({ libelle, montant }).cat;
  assert.equal(cat('Paiement · Djezzy'), 'telephone');
  assert.equal(cat('Paiement Internet SONELGAZ'), 'energie');
  assert.equal(cat('Retrait GAB'), 'especes');
  assert.equal(cat('Achat TPE SUPERETTE EL BARAKA'), 'courses');
  assert.equal(cat('Pharmacie Benali'), 'sante');
  assert.equal(cat('Versement', 45000), 'entrees');
  assert.equal(cat('Paiement TPE'), 'autres');
});

test('apprentissage : une correction s’applique aux semblables et aux prochains collages', () => {
  let memoire = { regles: [], appris: {} };
  let ops = [
    { id: 'a', libelle: 'Achat TPE BOUCHERIE 0123', montant: -900, cat: 'courses' },
    { id: 'b', libelle: 'Achat TPE BOUCHERIE 0456', montant: -1200, cat: 'courses' },
    { id: 'c', libelle: 'Pharmacie', montant: -300, cat: 'sante' },
  ];
  const r = apprendre(memoire, ops[0], 'restaurant', ops);
  assert.equal(r.semblables, 1);
  assert.deepEqual(r.operations.map((o) => o.cat), ['restaurant', 'restaurant', 'sante']);
  assert.equal(categoriser({ libelle: 'Achat TPE BOUCHERIE 0789', montant: -50 }, r.memoire).cat, 'restaurant');
});

test('règles de l’utilisateur avant tout le reste', () => {
  const memoire = { regles: [{ mot: 'Djezzy', cat: 'enfants' }], appris: {} };
  assert.equal(categoriser({ libelle: 'Paiement · Djezzy', montant: -1 }, memoire).cat, 'enfants');
});

test('résumé par catégorie', () => {
  const r = resumeParCategorie([
    { montant: -100, cat: 'courses' }, { montant: -300, cat: 'sante' }, { montant: -50, cat: 'courses' }, { montant: 1000, cat: 'entrees' },
  ]);
  assert.equal(r.sorties, 450);
  assert.equal(r.entrees, 1000);
  assert.deepEqual(r.lignes.map((l) => l.cat), ['sante', 'courses']);
});

test('motifs d’échec comptés sans le texte : sans date, sans montant', () => {
  assert.deepEqual(lireOperations('10000').motifs, { sansDate: 1, sansMontant: 1 });
  const r = lireOperations('05/12/2026 Superette');
  assert.equal(r.operations.length, 0);
  assert.equal(r.motifs.sansMontant, 1);
  assert.equal(r.motifs.sansDate, 0);
});
