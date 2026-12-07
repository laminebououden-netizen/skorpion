import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  creerObservateur, nettoyerConstat, nettoyerMessage, nettoyerErreur, resumerConstat, texteConstat, rapportRetour, appareilCourt,
} from '../src/lib/observateur.js';

const memoire = () => {
  const m = new Map();
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
};
const horloge = (t = Date.UTC(2026, 11, 7, 10)) => ({ maintenant: () => t, avance: (ms) => { t += ms; } });

test('rien n’est compté sans accord, puis tout s’arrête quand on le retire', () => {
  const s = memoire();
  const h = horloge();
  const o = creerObservateur(s, h);
  o.demarrer('courses');
  o.action('cocher', 40);
  o.erreur({ type: 'TypeError', message: 'x' });
  o.evenement('courses-vide');
  assert.equal(o.donnees.actif, null);
  assert.equal(o.donnees.sessions, 0);
  assert.deepEqual(Object.keys(o.donnees.actions), []);
  assert.equal(o.donnees.erreurs.length, 0);
  o.consentir(true);
  o.action('cocher', 40);
  assert.equal(o.donnees.actions.cocher.n, 1);
  o.consentir(false);
  o.action('cocher', 40);
  assert.equal(o.donnees.actions.cocher.n, 1);
});

test('temps par écran, pauses et nouvelle visite après 30 min', () => {
  const h = horloge();
  const o = creerObservateur(memoire(), h);
  o.consentir(true);
  o.demarrer('courses');
  h.avance(20_000);
  o.ecran('depenses');
  h.avance(5_000);
  o.pause(); // appli cachée : ce temps ne compte pas
  h.avance(40 * 60_000);
  o.reprise();
  h.avance(10_000);
  o.sauver();
  const d = o.donnees;
  assert.equal(d.ecrans.courses.ms, 20_000);
  assert.equal(d.ecrans.depenses.ms, 15_000);
  assert.equal(d.ecrans.depenses.visites, 1);
  assert.equal(d.tempsTotal, 35_000);
  assert.equal(d.sessions, 2);
});

test('latence : moyenne, max, médiane et actions lentes', () => {
  const o = creerObservateur(memoire(), horloge());
  o.consentir(true);
  for (const ms of [20, 30, 40, 700]) o.action('envoi-courses', ms);
  o.action('onglet-depenses', 1500);
  const r = resumerConstat(o.donnees);
  const a = r.actions.find((x) => x.nom === 'envoi-courses');
  assert.equal(a.n, 4);
  assert.equal(a.moyenne, 198);
  assert.equal(a.max, 700);
  assert.equal(a.mediane, '< 50 ms');
  assert.equal(r.actionsLentes, 2);
  assert.equal(r.clics, 5);
});

test('clics répétés : 3 sur la même commande en moins d’une seconde', () => {
  const o = creerObservateur(memoire(), horloge());
  o.consentir(true);
  assert.equal(o.clic('importer', 0), false);
  assert.equal(o.clic('importer', 300), false);
  assert.equal(o.clic('importer', 600), true);
  o.clic('importer', 5000);
  assert.equal(o.donnees.repetes.importer, 1);
});

test('aucun contenu : noms d’action libres refusés, messages d’erreur expurgés', () => {
  const o = creerObservateur(memoire(), horloge());
  o.consentir(true);
  o.action('Superette Amine 1500 DA', 10);
  o.action('<img src=x>', 10);
  o.action('حليب', 10);
  o.evenement('nimporte-quoi');
  assert.deepEqual(Object.keys(o.donnees.actions), []);
  assert.deepEqual(Object.keys(o.donnees.evenements), []);
  assert.equal(nettoyerMessage("Cannot read properties of undefined (reading 'Superette Amine')"), 'Cannot read properties of undefined (reading …)');
  assert.equal(nettoyerMessage('montant 15000 DA pour حليب'), 'montant # DA pour');
  assert.equal(nettoyerMessage('Unexpected token « Ahmed »'), 'Unexpected token …');
  const e = nettoyerErreur({ type: '<b>', message: 'x', source: 'file:///android_asset/index.html?nom=Ahmed', ligne: 12, colonne: 'a' });
  assert.deepEqual(e, { type: 'Error', msg: 'x', ou: 'index.html:12:0' });
});

test('erreurs identiques regroupées, liste bornée', () => {
  const o = creerObservateur(memoire(), horloge());
  o.consentir(true);
  for (let i = 0; i < 3; i++) o.erreur({ type: 'TypeError', message: 'a is undefined', source: 'app.js', ligne: 10, colonne: 2 });
  for (let i = 0; i < 40; i++) o.erreur({ type: 'Error', message: 'x', source: 'app.js', ligne: i, colonne: 0 });
  assert.equal(o.donnees.erreurs.length, 20);
  assert.ok(o.donnees.erreurs.length <= 20);
});

test('constat stocké piégé : nettoyé champ par champ', () => {
  const c = nettoyerConstat({
    v: 1, actif: 'oui', sessions: -3, tempsTotal: 'x',
    ecrans: { courses: { visites: 2, ms: 10 }, __proto__: { visites: 1 }, piege: { visites: 1 } },
    actions: { 'Ahmed 500 DA': { n: 1 }, cocher: { n: 2, ms: 'x', h: [1, 'a'] } },
    erreurs: [{ type: 'X<', msg: "nom 'Ahmed'", ou: '../../x', n: 2 }],
    evenements: { 'courses-vide': 2, autre: 5 },
    jours: { '2026-12-07': { s: 1 }, '<x>': { s: 1 } },
  });
  assert.equal(c.actif, null);
  assert.equal(c.sessions, 0);
  assert.equal(c.tempsTotal, 0);
  assert.deepEqual(Object.keys(c.ecrans), ['courses']);
  assert.deepEqual(Object.keys(c.actions), ['cocher']);
  assert.deepEqual(c.actions.cocher.h, [1, 0, 0, 0, 0, 0]);
  assert.equal(c.erreurs[0].type, 'Error');
  assert.equal(c.erreurs[0].msg, '');
  assert.deepEqual(Object.keys(c.evenements), ['courses-vide']);
  assert.deepEqual(Object.keys(c.jours), ['2026-12-07']);
  assert.equal(Object.getPrototypeOf(c.ecrans), null);
  assert.equal(nettoyerConstat('pas un objet').actif, null);
});

test('le constat se garde et se relit, l’oubli efface tout', () => {
  const s = memoire();
  const o = creerObservateur(s, horloge());
  o.consentir(true);
  o.action('cocher', 30);
  o.sauver();
  const o2 = creerObservateur(s, horloge());
  assert.equal(o2.donnees.actif, true);
  assert.equal(o2.donnees.actions.cocher.n, 1);
  o2.oublier();
  assert.equal(s.m.has('scorpion.constat'), false);
  assert.equal(o2.donnees.actif, null);
});

test('rapport : type, écran, description bornée, constat sans contenu', () => {
  const o = creerObservateur(memoire(), horloge());
  o.consentir(true);
  o.demarrer('depenses');
  o.action('envoi-ops', 820);
  o.evenement('ops-non-comprises');
  const constat = texteConstat(resumerConstat(o.donnees));
  assert.match(constat, /envoi-ops 1×/);
  assert.match(constat, /Actions les plus lentes : envoi-ops max 820 ms/);
  assert.match(constat, /passages non compris 1×/);
  const r = rapportRetour({
    type: 'bug', ecran: 'depenses', description: 'x'.repeat(5000), constat,
    appareil: appareilCourt('Mozilla/5.0 (Linux; Android 14; SM-A156) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36 ScorpionAndroid/1.1', 390, 844),
    date: Date.UTC(2026, 11, 7, 10), version: '1.1',
  });
  assert.match(r, /Type : Dysfonctionnement/);
  assert.match(r, /Écran : Masrouf/);
  assert.match(r, /Appareil : Android 14 · appli Android 1.1 · écran 390×844/);
  assert.doesNotMatch(r, /SM-A156/); // modèle exact du téléphone non repris
  assert.equal(r.match(/x+/g).sort((a, b) => b.length - a.length)[0].length, 2000);
  const sans = rapportRetour({ type: 'idee', ecran: 'autre', description: 'Liste partagée', constat: null, appareil: '?', date: 0, version: '1.1' });
  assert.match(sans, /Type : Proposition/);
  assert.doesNotMatch(sans, /Constat/);
});
