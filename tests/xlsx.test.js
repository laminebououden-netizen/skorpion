import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { ecrireClasseur, lireClasseur, xlInflate, xlNeutraliser, xlRestaurer, octetsVersBase64, base64VersOctets } from '../src/lib/xlsx.js';
import { exporterXlsx, importerXlsx, nomFichierXlsx } from '../src/lib/classeur.js';
import { etatVide } from '../src/lib/store.js';

const piege = '<img src=x onerror=alert(1)>';
const dec = new TextDecoder();

function etatExemple() {
  const e = etatVide();
  e.articles.push({ id: 'a1', cle: 'pain', nom: 'Pain', ar: 'خبز', rayon: 'pain', qte: 2, unite: 'kg', pris: true, ajoute: new Date(2026, 11, 8, 9, 30).getTime() });
  e.articles.push({ id: 'a2', nom: 'Lait', rayon: 'laitier', qte: null, pris: false, ajoute: new Date(2026, 11, 8, 9, 31).getTime() });
  e.operations.push({ id: 'o1', date: '2026-12-05', heure: '10:30', libelle: 'Paiement TPE Ardis', montant: -1500.5, cat: 'courses', manuel: false });
  e.operations.push({ id: 'o2', date: '2026-12-01', heure: '', libelle: 'Virement reçu', montant: 40000, cat: 'entrees', manuel: true });
  e.memoire.regles.push({ mot: 'Djezzy', cat: 'telephone' });
  e.memoire.appris['paiement tpe ardis'] = 'courses';
  e.historique.pain = { n: 3, nom: 'Pain', cle: 'pain', rayon: 'pain', ar: 'خبز' };
  return e;
}

// Petit zip (deflate) pour simuler un fichier réenregistré par Excel.
function zipDeflate(fichiers) {
  const enc = new TextEncoder(), parts = [], central = [];
  let off = 0;
  for (const [nom, texte] of Object.entries(fichiers)) {
    const n = enc.encode(nom), brut = enc.encode(texte), d = deflateRawSync(brut);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(8, 8); l.writeUInt32LE(d.length, 18); l.writeUInt32LE(brut.length, 22); l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(brut.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
    parts.push(l, n, d); central.push(c, n); off += 30 + n.length + d.length;
  }
  const taille = central.reduce((s, b) => s + b.length, 0);
  const fin = Buffer.alloc(22); fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(central.length / 2, 8); fin.writeUInt16LE(central.length / 2, 10); fin.writeUInt32LE(taille, 12); fin.writeUInt32LE(off, 16);
  return new Uint8Array(Buffer.concat([...parts, ...central, fin]));
}

const CLASSEUR_EXCEL = (feuille, partagees = '') => ({
  'xl/workbook.xml': '<?xml version="1.0"?><x:workbook xmlns:x="ns" xmlns:r="r"><x:sheets><x:sheet name="Opérations" sheetId="1" r:id="rId1"/></x:sheets></x:workbook>',
  'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Type="ws" Target="/xl/worksheets/sheet1.xml"/></Relationships>',
  'xl/sharedStrings.xml': `<sst>${partagees}</sst>`,
  'xl/worksheets/sheet1.xml': `<worksheet><sheetData>${feuille}</sheetData></worksheet>`,
});

test('aller-retour : la sauvegarde Excel redonne exactement les mêmes données', () => {
  const e = etatExemple();
  const r = importerXlsx(exporterXlsx(e, '1.2.4'));
  assert.deepEqual(r.articles, e.articles.map((a) => ({ ...a, cle: a.cle ?? null, ar: a.ar, detail: undefined, unite: a.unite })));
  assert.deepEqual(r.operations, e.operations);
  assert.deepEqual(r.memoire.regles, e.memoire.regles);
  assert.equal(r.memoire.appris['paiement tpe ardis'], 'courses');
  assert.deepEqual({ ...r.historique.pain }, e.historique.pain);
});

test('le fichier est un vrai classeur : feuilles nommées, titres de colonnes, textes arabes', () => {
  const f = lireClasseur(exporterXlsx(etatExemple(), '1.2.4'));
  assert.deepEqual(f.map((x) => x.nom), ['Scorpion', 'Courses', 'Opérations', 'Règles', 'Appris', 'Historique']);
  assert.equal(f[0].lignes[0][0], 'Sauvegarde Scorpion');
  assert.deepEqual(f[2].lignes[0].slice(0, 4), ['Date', 'Heure', 'Libellé', 'Montant (DA)']);
  assert.equal(f[1].lignes[1][1], 'خبز');
  assert.equal(f[2].lignes[1][3], -1500.5); // montant enregistré comme nombre
  assert.match(nomFichierXlsx(new Date(2026, 11, 8)), /^scorpion-2026-12-08\.xlsx$/);
});

test('formules neutralisées à l’écriture, restaurées à la relecture', () => {
  for (const s of ['=1+1', '+33', '-cmd', '@SUM(A1)', '\tx']) assert.equal(xlNeutraliser(s), "'" + s);
  assert.equal(xlNeutraliser('Pain'), 'Pain');
  assert.equal(xlRestaurer("'=1+1"), '=1+1');
  assert.equal(xlRestaurer("'normal"), "'normal");
  const e = etatVide();
  e.articles.push({ id: 'a', nom: '=HYPERLINK("http://x","clic")', rayon: 'autre' });
  const o = exporterXlsx(e);
  const xml = dec.decode(o);
  assert.ok(!xml.includes('<f>'), 'aucune formule écrite');
  assert.ok(xml.includes('\'=HYPERLINK(&quot;http://x&quot;,&quot;clic&quot;)'));
  assert.equal(importerXlsx(o).articles[0].nom, '=HYPERLINK("http://x","clic")');
});

test('textes piégés : XML échappé à l’écriture, valeurs vérifiées à la relecture', () => {
  const e = etatVide();
  e.articles.push({ id: 'a', nom: piege + '\u0001</t></is></c>', rayon: 'pain' });
  e.operations.push({ id: 'o', date: '2026-12-05', heure: '', libelle: ']]><x>&amp;', montant: -1, cat: 'courses' });
  const r = importerXlsx(exporterXlsx(e));
  assert.equal(r.articles[0].nom, piege + '</t></is></c>'); // reste un texte, échappé à l'affichage
  assert.equal(r.operations[0].libelle, ']]><x>&amp;');
});

test('fichier réenregistré par Excel (compressé, chaînes partagées, formules) : seules les valeurs comptent', () => {
  const feuille = '<x:row r="1"><x:c r="A1" t="s"><x:v>0</x:v></x:c><x:c r="B1" t="s"><x:v>1</x:v></x:c><x:c r="C1" t="s"><x:v>2</x:v></x:c><x:c r="D1" t="s"><x:v>3</x:v></x:c><x:c r="E1" t="s"><x:v>4</x:v></x:c></x:row>'
    + '<x:row r="2"><x:c r="A2"><x:v>46361</x:v></x:c><x:c r="B2"><x:v>0.4375</x:v></x:c><x:c r="C2" t="s"><x:v>5</x:v></x:c><x:c r="D2"><x:f>-1000-500</x:f><x:v>-1500</x:v></x:c><x:c r="E2" t="s"><x:v>6</x:v></x:c></x:row>'
    + '<x:row r="4"><x:c r="A4" t="inlineStr"><x:is><x:t>06/12/2026</x:t></x:is></x:c><x:c r="C4" t="str"><x:f>HYPERLINK("x")</x:f><x:v>lien</x:v></x:c><x:c r="D4" t="inlineStr"><x:is><x:t>-2 000,50 DA</x:t></x:is></x:c><x:c r="E4" t="inlineStr"><x:is><x:t>__proto__</x:t></x:is></x:c></x:row>';
  const partagees = ['Date', 'Heure', 'Libellé', 'Montant (DA)', 'Catégorie', 'Achat &lt;b&gt;', 'Santé']
    .map((t) => `<x:si><x:r><x:t>${t}</x:t></x:r><x:rPh><x:t>ignoré</x:t></x:rPh></x:si>`).join('');
  const r = importerXlsx(zipDeflate(CLASSEUR_EXCEL(feuille, partagees)));
  assert.equal(r.operations.length, 2);
  assert.deepEqual([r.operations[0].date, r.operations[0].heure, r.operations[0].libelle, r.operations[0].montant, r.operations[0].cat],
    ['2026-12-05', '10:30', 'Achat <b>', -1500, 'sante']);
  assert.deepEqual([r.operations[1].date, r.operations[1].libelle, r.operations[1].montant, r.operations[1].cat], ['2026-12-06', 'lien', -2000.5, 'autres']);
});

test('fichiers refusés avec un message clair', () => {
  assert.throws(() => importerXlsx(new TextEncoder().encode('pas un zip')), /pas un classeur Excel/);
  assert.throws(() => importerXlsx(new Uint8Array(10_000_001)), /trop grand/);
  assert.throws(() => importerXlsx(ecrireClasseur([{ nom: 'Budget', lignes: [['Mois', 'Total'], ['janvier', 3]] }])), /pas une sauvegarde Scorpion/);
  assert.throws(() => importerXlsx('texte'), /pas un classeur Excel/);
  const abime = exporterXlsx(etatExemple());
  assert.throws(() => importerXlsx(abime.slice(0, abime.length - 30)), /./);
});

test('bombe zip : la décompression s’arrête au plafond', () => {
  const enorme = deflateRawSync(Buffer.alloc(5_000_000));
  assert.ok(enorme.length < 10_000);
  assert.throws(() => xlInflate(new Uint8Array(enorme), 1_000_000), /trop grand/);
  assert.equal(xlInflate(new Uint8Array(enorme)).length, 5_000_000);
});

test('décompresseur : textes variés identiques à zlib', () => {
  const texte = Buffer.from('Lqadya: khobz, 7lib, زيت, sucre… '.repeat(500) + Array.from({ length: 3000 }, (_, i) => i * 7919 % 251).join(','));
  for (const niveau of [0, 1, 6, 9]) assert.deepEqual(Buffer.from(xlInflate(new Uint8Array(deflateRawSync(texte, { level: niveau })))), texte);
  assert.throws(() => xlInflate(new Uint8Array([0xff, 0xff, 0xff])), /abîmé/);
});

test('base64 aller-retour (passage vers Android)', () => {
  const o = exporterXlsx(etatExemple());
  assert.deepEqual(base64VersOctets(octetsVersBase64(o)), o);
});
