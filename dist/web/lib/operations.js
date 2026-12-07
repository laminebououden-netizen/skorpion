// Lecture des opérations Edahabia / BaridiMob collées par l'utilisateur
// (historique copié depuis BaridiMob, ou texte d'un SMS d'alerte).
// Aucune forme exacte n'est supposée : on cherche une date et un montant par opération.
import { normalize, toLatinDigits } from './normalize.js';

const MOIS = {
  janv: 1, jan: 1, janvier: 1, fevr: 2, fev: 2, fevrier: 2, mars: 3, avr: 4, avril: 4, mai: 5, juin: 6,
  juil: 7, juillet: 7, aout: 8, sept: 9, sep: 9, septembre: 9, oct: 10, octobre: 10, nov: 11, novembre: 11,
  dec: 12, decembre: 12, 'févr': 2, 'février': 2, 'août': 8, 'déc': 12, 'décembre': 12,
  'جانفي': 1, 'فيفري': 2, 'مارس': 3, 'افريل': 4, 'ماي': 5, 'جوان': 6, 'جويليه': 7, 'اوت': 8,
  'سبتمبر': 9, 'اكتوبر': 10, 'نوفمبر': 11, 'ديسمبر': 12,
};

const RE_DATE_NUM = /\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b|\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/g;
const RE_DATE_MOIS = new RegExp(
  `\\b(\\d{1,2})\\s+(${Object.keys(MOIS).sort((a, b) => b.length - a.length).join('|')})\\.?\\s+(\\d{4})\\b`,
  'gi',
);
const RE_HEURE = /\b(\d{1,2})[:h](\d{2})(?::(\d{2}))?\b/g;
const DEVISE = '(?:da|dzd|dinars?|د\\.?ج|دج|دينار)';
const RE_MONTANT_DEVISE = new RegExp(
  `([+\\-−]?\\s?)(\\d{1,3}(?:[ .,]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)\\s?${DEVISE}(?![a-z])` +
    `|${DEVISE}\\s?([+\\-−]?\\s?)(\\d{1,3}(?:[ .,]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)`,
  'gi',
);
// Sans devise : montant signé ou avec décimales (« -2 500,00 »).
const RE_MONTANT_NU = /(^|[\s:])([+\-−]\s?)?(\d{1,3}(?:[ .]\d{3})+[.,]\d{2}|\d+[.,]\d{2}|[+\-−]\s?\d{1,3}(?:[ .]\d{3})+|[+\-−]\s?\d+)(?=\s|$)/g;

const MOTS_SOLDE = /(solde|disponible|nouveau solde|رصيد|الرصيد)\s*[:=]?\s*$/i;
const MOTS_CREDIT = /\b(versement|verse|virement recu|recu|reception|credit|credite|remboursement|salaire|pension|depot|transfert recu|alimentation|ccp vers carte)\b|ايداع|تحويل وارد|استلام|دفع لصالحكم/;
const MOTS_DEBIT = /\b(paiement|achat|retrait|debit|debite|prelevement|virement emis|transfert envoye|envoi|frais|commission|recharge|facture)\b|سحب|دفع|شراء|اقتطاع/;

export function lireMontant(str) {
  let s = toLatinDigits(str).replace(/[\s  ]/g, '');
  const dernierPoint = s.lastIndexOf('.');
  const derniereVirgule = s.lastIndexOf(',');
  if (dernierPoint >= 0 && derniereVirgule >= 0) {
    const dec = Math.max(dernierPoint, derniereVirgule);
    s = s.slice(0, dec).replace(/[.,]/g, '') + '.' + s.slice(dec + 1);
  } else {
    const sep = dernierPoint >= 0 ? '.' : derniereVirgule >= 0 ? ',' : null;
    if (sep) {
      const parts = s.split(sep);
      const fin = parts[parts.length - 1];
      if (parts.length === 2 && fin.length <= 2) s = parts[0] + '.' + fin;
      else s = parts.join('');
    }
  }
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
}

function iso(j, m, a) {
  j = +j; m = +m; a = +a;
  if (a < 100) a += 2000;
  if (!(m >= 1 && m <= 12 && j >= 1 && j <= 31 && a >= 2000 && a <= 2100)) return null;
  return `${a}-${String(m).padStart(2, '0')}-${String(j).padStart(2, '0')}`;
}

function trouverDates(ligne) {
  const out = [];
  for (const m of ligne.matchAll(RE_DATE_NUM)) {
    const d = m[1] ? iso(m[3], m[2], m[1]) : iso(m[4], m[5], m[6]);
    if (d) out.push({ date: d, index: m.index, fin: m.index + m[0].length });
  }
  for (const m of ligne.matchAll(RE_DATE_MOIS)) {
    const d = iso(m[1], MOIS[m[2].toLowerCase()] ?? MOIS[normalize(m[2])], m[3]);
    if (d) out.push({ date: d, index: m.index, fin: m.index + m[0].length });
  }
  return out;
}

function dansZone(i, zones) {
  return zones.some((z) => i >= z.index && i < z.fin);
}

function trouverMontants(ligne, zonesExclues, avecDevise) {
  const out = [];
  const re = avecDevise ? RE_MONTANT_DEVISE : RE_MONTANT_NU;
  re.lastIndex = 0;
  for (const m of ligne.matchAll(re)) {
    let signe, nombre, index;
    if (avecDevise) {
      signe = (m[1] ?? m[3] ?? '').trim();
      nombre = m[2] ?? m[4];
      index = m.index;
    } else {
      signe = (m[2] ?? '').trim();
      nombre = m[3];
      index = m.index + m[1].length;
      const s2 = nombre.match(/^([+\-−])\s?/);
      if (s2) { signe = s2[1]; nombre = nombre.slice(s2[0].length); }
    }
    if (dansZone(index + (m[0].length > 1 ? 1 : 0), zonesExclues)) continue;
    const valeur = lireMontant(nombre);
    if (valeur == null || valeur === 0) continue;
    const avant = ligne.slice(Math.max(0, index - 30), index);
    out.push({
      valeur,
      signe: signe === '-' || signe === '−' ? -1 : signe === '+' ? 1 : 0,
      solde: MOTS_SOLDE.test(avant),
      index,
      fin: index + m[0].length,
    });
  }
  return out;
}

function analyserLigne(brute, avecDevise) {
  const ligne = toLatinDigits(brute).replace(/[  ]/g, ' ');
  const dates = trouverDates(ligne);
  const heures = [...ligne.matchAll(RE_HEURE)].map((m) => ({
    heure: `${m[1].padStart(2, '0')}:${m[2]}`, index: m.index, fin: m.index + m[0].length,
  })).filter((h) => !dansZone(h.index, dates));
  const montants = trouverMontants(ligne, [...dates, ...heures], avecDevise);
  return { brute: ligne, dates, heures, montants, principaux: montants.filter((m) => !m.solde) };
}

// Regroupe les lignes en opérations : une date et un montant (hors solde) par opération.
function grouper(lignes) {
  const groupes = [];
  let g = null;
  const nouveau = () => ({ lignes: [], date: false, montant: false });
  for (const l of lignes) {
    const aDate = l.dates.length > 0;
    const aMontant = l.principaux.length > 0;
    if (!g) g = nouveau();
    const coupe = (aDate && g.date) || (aMontant && g.montant && g.date);
    if (coupe) {
      // les lignes de pur texte à la fin du groupe précédent annoncent le suivant (« Paiement TPE »)
      const suivantes = [];
      while (g.lignes.length) {
        const der = g.lignes[g.lignes.length - 1];
        if (der.dates.length || der.montants.length) break;
        suivantes.unshift(g.lignes.pop());
      }
      groupes.push(g);
      g = nouveau();
      g.lignes.push(...suivantes);
    }
    g.lignes.push(l);
    g.date ||= aDate;
    g.montant ||= aMontant;
  }
  if (g && g.lignes.length) groupes.push(g);
  return groupes;
}

const BRUIT = /\b(alg[ée]rie poste|cher client|chere cliente|votre carte|votre compte|carte edahabia|edahabia|baridimob|montant|operation|effectue[e]?|a ete|le|la|de|du|a|au|chez|ref|reference|n°|no|num|solde|disponible|nouveau|date|heure|merci|dzd|da)\b\.?:?/gi;

function libelleDe(groupe) {
  const morceaux = [];
  for (const l of groupe.lignes) {
    let t = l.brute;
    const zones = [...l.dates, ...l.heures, ...l.montants].sort((a, b) => b.index - a.index);
    for (const z of zones) {
      let debut = z.index;
      if (z.solde) {
        const avant = t.slice(0, debut);
        const m = avant.match(/(solde|disponible|nouveau solde|رصيد|الرصيد)[^.]*$/i);
        if (m) debut = avant.length - m[0].length;
      }
      t = t.slice(0, debut) + ' ' + t.slice(z.fin);
    }
    morceaux.push(t);
  }
  let texte = morceaux.join(' · ');
  const chez = texte.match(/\b(?:chez|aupres de|lada)\s+([A-Za-z0-9][^.·\n]{1,40})|(?:لدى|عند)\s+([^.·\n]{2,40})/i);
  const type = texte.match(/\b(paiement|achat|retrait|virement|versement|transfert|recharge|prelevement|prélèvement)\b/i);
  const sms = /algerie poste|alg[ée]rie poste|effectu|votre (carte|compte)|cher client/i.test(texte);
  texte = texte
    .replace(/\b(?:dzd|da)\b|د\.?ج|دج|بتاريخ|الرصيد|رصيد/gi, ' ')
    .replace(/[|;]+/g, ' ');
  if (sms) texte = texte.replace(BRUIT, ' ');
  texte = texte
    .replace(/\s*·\s*(·\s*)*/g, ' · ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s·:,.\-–]+|[\s·:,.\-–]+$/g, '');
  const cap = (w) => w[0].toUpperCase() + w.slice(1).toLowerCase();
  if (chez) {
    const qui = (chez[1] || chez[2]).trim().replace(/[\s.]+$/, '');
    return (type ? cap(type[1]) + ' · ' : '') + qui;
  }
  if (sms && type) {
    const reste = texte.replace(new RegExp('\\b' + type[1] + '\\b', 'i'), '').replace(/^[\s·:,.\-–]+|[\s·:,.\-–]+$/g, '');
    return cap(type[1]) + (reste ? ' · ' + reste : '');
  }
  return texte || 'Opération';
}

function sensDe(groupe, montant) {
  if (montant.signe) return montant.signe;
  const t = normalize(groupe.lignes.map((l) => l.brute).join(' '));
  if (MOTS_CREDIT.test(t)) return 1;
  if (MOTS_DEBIT.test(t)) return -1;
  return -1; // par défaut une opération de carte est une dépense
}

// Clé du libellé pour reconnaître les opérations semblables (sans chiffres ni références).
export function cleLibelle(libelle) {
  return normalize(libelle)
    .replace(/\d+/g, ' ')
    .replace(/[^a-z؀-ۿ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function lireOperations(texte) {
  const brut = String(texte ?? '');
  const avecDevise = new RegExp(RE_MONTANT_DEVISE.source, 'i').test(toLatinDigits(brut));
  const lignes = brut
    .split(/\r?\n/)
    .flatMap((l) => l.split(/(?<=\.)\s+(?=(?:paiement|retrait|achat|versement|virement)\b)/i))
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => analyserLigne(l, avecDevise));
  const operations = [];
  const ignorees = [];
  const motifs = { sansDate: 0, sansMontant: 0 }; // pourquoi un passage n'a pas été lu (compté, sans son texte)
  const vus = new Map();
  for (const g of grouper(lignes)) {
    const date = g.lignes.flatMap((l) => l.dates)[0]?.date;
    const montant = g.lignes.flatMap((l) => l.principaux)[0];
    if (!date || !montant) {
      if (!date) motifs.sansDate++;
      if (!montant) motifs.sansMontant++;
      ignorees.push(g.lignes.map((l) => l.brute).join(' '));
      continue;
    }
    const heure = g.lignes.flatMap((l) => l.heures)[0]?.heure || '';
    const libelle = libelleDe(g);
    const sens = sensDe(g, montant);
    const base = `${date}|${heure}|${sens * montant.valeur}|${cleLibelle(libelle)}`;
    const n = (vus.get(base) || 0) + 1; // deux cafés identiques le même jour restent deux opérations
    vus.set(base, n);
    operations.push({ id: `${base}#${n}`, date, heure, libelle, montant: sens * montant.valeur });
  }
  return { operations, ignorees, motifs };
}
