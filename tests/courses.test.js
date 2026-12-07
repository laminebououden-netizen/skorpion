import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lireCourses, reconnaitre } from '../src/lib/courses.js';

const noms = (t) => lireCourses(t).map((a) => a.nom);
const resume = (t) => lireCourses(t).map((a) => [a.nom, a.qte ?? null, a.unite ?? null]);

test('phrase mélangée arabe + latin : un seul article pour « كوش pampers »', () => {
  assert.deepEqual(noms('جيب لي كوش pampers fi yedek'), ['Couches']);
});
test('liaison « w » et quantité avant le produit', () => {
  assert.deepEqual(resume('jib 2 khobz w hlib'), [['Pain', 2, null], ['Lait', null, null]]);
});
test('virgule, unités et nombres en darija', () => {
  assert.deepEqual(resume('1kg batata, zouj kilo tmatem et du fromage'), [
    ['Pommes de terre', 1, 'kg'], ['Tomates', 2, 'kg'], ['Fromage', null, null],
  ]);
});
test('message WhatsApp copié, article arabe « ال », liaison « و », « 3afak » n’est pas un nombre', () => {
  assert.deepEqual(noms('[07/12/2026, 10:22] Yemma: jibli الحليب و السكر 3afak'), ['Lait', 'Sucre']);
});
test('quantité après le produit, chiffres arabes', () => {
  assert.deepEqual(resume('حليب جوج باكيات'), [['Lait', 2, 'paquet']]);
  assert.deepEqual(resume('زيت ٥ لتر'), [['Huile', 5, 'L']]);
  assert.deepEqual(resume('نص كيلو لحم'), [['Viande', 0.5, 'kg']]);
});
test('variantes d’écriture arabizi reconnues', () => {
  assert.deepEqual(noms('khoubz'), ['Pain']);
  assert.deepEqual(noms('7lib'), ['Lait']);
  assert.deepEqual(noms('9ahwa'), ['Café']);
});
test('liste à puces sur plusieurs lignes', () => {
  assert.deepEqual(noms('- tide\n- javel\n- 3 sachets de lait'), ['Lessive', 'Eau de Javel', 'Lait']);
});
test('produit inconnu gardé tel quel', () => {
  assert.deepEqual(lireCourses('chargeur telephone').map((a) => [a.nom, a.rayon]), [['chargeur telephone', 'autre']]);
});
test('précision gardée avec le produit', () => {
  assert.equal(lireCourses('khobz frais')[0].detail, 'frais');
});

test('essai réel du 7 déc. : texte partagé avec emoji et mots arabes', () => {
  assert.deepEqual(
    lireCourses('Tmatem, باطاطا ،سكالوب،😭, menthe fraîche').map((a) => [a.nom, a.rayon]),
    [['Tomates', 'legumes'], ['Pommes de terre', 'legumes'], ['Escalope', 'viande'], ['Menthe', 'legumes']],
  );
});

test('emojis seuls ignorés, emoji collé à un mot retiré', () => {
  assert.deepEqual(lireCourses('😭'), []);
  assert.deepEqual(lireCourses('👍🏽, ❤️ , 🙏'), []);
  assert.deepEqual(noms('khobz😭 w hlib 👍'), ['Pain', 'Lait']);
});

test('produits courants ajoutés au lexique', () => {
  assert.deepEqual(noms('tagliatelles, spaghettis, penne'), ['Pâtes', 'Pâtes', 'Pâtes']);
  assert.deepEqual(noms('moutarde, خردل'), ['Moutarde', 'Moutarde']);
  assert.deepEqual(noms('escalope, سكالوب, اسكالوب'), ['Escalope', 'Escalope', 'Escalope']);
  assert.deepEqual(noms('نعناع, na3na3'), ['Menthe', 'Menthe']);
  assert.deepEqual(noms('thons, dinde fumée, cachir'), ['Thon', 'Charcuterie', 'Charcuterie']);
  assert.deepEqual(noms('بطاطس, طماطيم'), ['Pommes de terre', 'Tomates']);
});

test('un article noté avant l’ajout au lexique est reconnu ensuite', () => {
  const a = reconnaitre({ id: 'x', cle: null, nom: 'moutarde', rayon: 'autre', qte: 2, pris: false });
  assert.equal(a.cle, 'moutarde');
  assert.equal(a.rayon, 'epicerie');
  assert.equal(a.qte, 2);
  const inconnu = { id: 'y', cle: null, nom: 'fond delice', rayon: 'autre' };
  assert.equal(reconnaitre(inconnu), inconnu);
});
