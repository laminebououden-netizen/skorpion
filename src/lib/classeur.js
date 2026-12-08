// Sauvegarde de Scorpion en classeur Excel (.xlsx) et retour.
// Une feuille par sorte de données, titres de colonnes en français. Le fichier reste lisible et modifiable
// dans Excel, Google Sheets ou WPS ; à la relecture, les colonnes sont retrouvées par leur titre,
// puis chaque valeur passe par migrer() comme une sauvegarde texte : rien n'est cru sur parole.
import { ecrireClasseur, lireClasseur } from './xlsx.js';
import { CATEGORIES } from './categories.js';
import { RAYONS } from './lexique.js';
import { migrer, VERSION_DONNEES } from './store.js';

export const CL_MARQUE = 'Sauvegarde Scorpion';
export const CL_TYPE_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const CL_COLONNES = {
  Courses: ['Article', 'En arabe', 'Détail', 'Rayon', 'Quantité', 'Unité', 'Pris', 'Ajouté le', 'Clé produit', 'Identifiant'],
  Opérations: ['Date', 'Heure', 'Libellé', 'Montant (DA)', 'Catégorie', 'Saisie à la main', 'Identifiant'],
  Règles: ['Mot du libellé', 'Catégorie'],
  Appris: ['Libellé appris', 'Catégorie'],
  Historique: ['Clé', 'Article', 'En arabe', 'Clé produit', 'Rayon', 'Nombre d’achats'],
};

const clPad = (n) => String(n).padStart(2, '0');
const clDateHeure = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${clPad(d.getMonth() + 1)}-${clPad(d.getDate())} ${clPad(d.getHours())}:${clPad(d.getMinutes())}`;
};
const clCat = (id) => CATEGORIES.find((c) => c.id === id)?.fr ?? 'Autres';
const clRayon = (id) => RAYONS[id]?.fr ?? RAYONS.autre.fr;

// Nom proposé pour le fichier : scorpion-AAAA-MM-JJ.xlsx
export function nomFichierXlsx(maintenant = new Date()) {
  return `scorpion-${clDateHeure(maintenant.getTime()).slice(0, 10)}.xlsx`;
}

export function exporterXlsx(etat, versionAppli = '', maintenant = new Date()) {
  const e = migrer(etat);
  const avec = (nom, lignes, largeurs) => ({ nom, lignes: [CL_COLONNES[nom], ...lignes], largeurs });
  return ecrireClasseur([
    { nom: 'Scorpion', entete: false, largeurs: [26, 60], lignes: [
      [CL_MARQUE],
      ['Créée le', clDateHeure(maintenant.getTime())],
      ['Version de l’appli', String(versionAppli)],
      ['Version des données', VERSION_DONNEES],
      ['Contenu', `${e.articles.length} article(s), ${e.operations.length} opération(s), ${e.memoire.regles.length} règle(s)`],
      [],
      ['Pour la remettre dans Scorpion', 'Réglages → Fichier Excel → Ouvrir un fichier Excel. Elle remplace les données du téléphone.'],
      ['Modifier ce fichier', 'Possible : ne changez pas les titres des colonnes ni les noms des feuilles.'],
      ['Confidentialité', 'Ce fichier contient vos dépenses : gardez-le dans un endroit sûr.'],
    ] },
    avec('Courses', e.articles.map((a) => [a.nom, a.ar ?? '', a.detail ?? '', clRayon(a.rayon), a.qte ?? '', a.unite ?? '', a.pris ? 'oui' : 'non', clDateHeure(a.ajoute), a.cle ?? '', a.id]),
      [24, 16, 18, 22, 10, 10, 6, 17, 14, 14]),
    avec('Opérations', e.operations.map((o) => [o.date, o.heure, o.libelle, o.montant, clCat(o.cat), o.manuel ? 'oui' : 'non', o.id]),
      [12, 7, 40, 14, 22, 10, 30]),
    avec('Règles', e.memoire.regles.map((r) => [r.mot, clCat(r.cat)]), [30, 22]),
    avec('Appris', Object.entries(e.memoire.appris).map(([k, c]) => [k, clCat(c)]), [40, 22]),
    avec('Historique', Object.entries(e.historique).map(([k, h]) => [k, h.nom, h.ar ?? '', h.cle ?? '', clRayon(h.rayon), h.n]),
      [24, 24, 16, 14, 22, 10]),
  ]);
}

/* ---------- Relecture ---------- */

const clCle = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, "'").toLowerCase().replace(/\s+/g, ' ').trim();
const CL_CATS = new Map(CATEGORIES.flatMap((c) => [[clCle(c.id), c.id], [clCle(c.fr), c.id], [clCle(c.dz), c.id]]));
const CL_RAYONS = new Map(Object.entries(RAYONS).flatMap(([id, r]) => [[clCle(id), id], [clCle(r.fr), id], [clCle(r.ar), id]]));
const clTexte = (v) => (v == null ? '' : typeof v === 'number' ? String(v) : typeof v === 'string' ? v.trim() : '');
const clOui = (v) => v === true || /^(oui|o|yes|y|1|vrai|true|x|✓|✔)$/i.test(clTexte(v));

// Nombre écrit à la française ou à l'anglaise (« -1 500,50 », « 1,500.50 », « 1500 DA »).
function clNombre(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = clTexte(v).replace(/\s| | |da$|dzd$/gi, '').replace(/^−/, '-');
  if (!s) return null;
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}

// Date : texte AAAA-MM-JJ ou JJ/MM/AAAA, ou nombre de jours façon Excel (si la case a été retapée).
function clDate(v) {
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86_400_000);
    return d.toISOString().slice(0, 10);
  }
  const s = clTexte(v);
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return `${m[1]}-${clPad(m[2])}-${clPad(m[3])}`;
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(s);
  if (m) return `${m[3]}-${clPad(m[2])}-${clPad(m[1])}`;
  return null;
}
function clHeure(v) {
  if (typeof v === 'number' && v >= 0 && v < 1) {
    const min = Math.round(v * 1440) % 1440;
    return `${clPad(Math.floor(min / 60))}:${clPad(min % 60)}`;
  }
  const m = /^(\d{1,2})[:hH](\d{2})/.exec(clTexte(v));
  return m && +m[1] < 24 && +m[2] < 60 ? `${clPad(m[1])}:${m[2]}` : '';
}
function clHorodatage(v) {
  if (typeof v === 'number' && v > 20000 && v < 80000) return Math.round((v - 25569) * 86_400_000 + new Date().getTimezoneOffset() * 60_000);
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(clTexte(v));
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0)).getTime() : undefined;
}

// Lignes d'une feuille → objets { titreNormalisé: valeur }, d'après la première ligne non vide.
function clObjets(feuille, nom) {
  if (!feuille) return [];
  const lignes = feuille.lignes;
  const i = lignes.findIndex((l) => l.some((x) => x != null && x !== ''));
  if (i < 0) return [];
  const titres = lignes[i].map(clCle);
  const attendus = CL_COLONNES[nom].map(clCle);
  if (!titres.includes(attendus[0])) return [];
  const sortie = [];
  for (const l of lignes.slice(i + 1)) {
    if (!l.some((x) => x != null && x !== '')) continue;
    const o = Object.create(null);
    titres.forEach((t, j) => { if (attendus.includes(t)) o[t] = l[j] ?? null; });
    sortie.push(o);
  }
  return sortie;
}

// Uint8Array (.xlsx) → état Scorpion vérifié. Lève une erreur au message lisible si le fichier ne convient pas.
export function importerXlsx(octets) {
  const feuilles = lireClasseur(octets);
  const parNom = new Map(feuilles.map((f) => [clCle(f.nom), f]));
  const c = (nom) => clObjets(parNom.get(clCle(nom)), nom);
  const k = (nom, i) => clCle(CL_COLONNES[nom][i]);
  const courses = c('Courses'), operations = c('Opérations'), regles = c('Règles'), appris = c('Appris'), historique = c('Historique');
  const marque = feuilles.some((f) => f.lignes.some((l) => l.some((x) => x === CL_MARQUE)));
  if (!marque && !courses.length && !operations.length && !regles.length && !historique.length) {
    throw new Error('Ce fichier n’est pas une sauvegarde Scorpion.');
  }
  const brut = {
    app: 'scorpion',
    version: VERSION_DONNEES,
    articles: courses.map((o) => ({
      nom: clTexte(o[k('Courses', 0)]),
      ar: clTexte(o[k('Courses', 1)]),
      detail: clTexte(o[k('Courses', 2)]),
      rayon: CL_RAYONS.get(clCle(o[k('Courses', 3)])) ?? 'autre',
      qte: clNombre(o[k('Courses', 4)]),
      unite: clTexte(o[k('Courses', 5)]),
      pris: clOui(o[k('Courses', 6)]),
      ajoute: clHorodatage(o[k('Courses', 7)]),
      cle: clTexte(o[k('Courses', 8)]) || null,
      id: clTexte(o[k('Courses', 9)]),
    })).filter((a) => a.nom),
    operations: operations.map((o) => {
      const date = clDate(o[k('Opérations', 0)]), heure = clHeure(o[k('Opérations', 1)]);
      const libelle = clTexte(o[k('Opérations', 2)]), montant = clNombre(o[k('Opérations', 3)]);
      return {
        id: clTexte(o[k('Opérations', 6)]) || `${date}|${heure}|${montant}|${libelle}`.slice(0, 600),
        date, heure, libelle, montant,
        cat: CL_CATS.get(clCle(o[k('Opérations', 4)])) ?? 'autres',
        manuel: clOui(o[k('Opérations', 5)]),
      };
    }),
    memoire: {
      regles: regles.map((o) => ({ mot: clTexte(o[k('Règles', 0)]), cat: CL_CATS.get(clCle(o[k('Règles', 1)])) ?? 'autres' })),
      appris: Object.fromEntries(appris
        .map((o) => [clTexte(o[k('Appris', 0)]), CL_CATS.get(clCle(o[k('Appris', 1)])) ?? 'autres'])
        .filter(([cle]) => cle && cle !== '__proto__')),
    },
    historique: Object.fromEntries(historique
      .map((o) => [clTexte(o[k('Historique', 0)]), {
        nom: clTexte(o[k('Historique', 1)]),
        ar: clTexte(o[k('Historique', 2)]),
        cle: clTexte(o[k('Historique', 3)]) || null,
        rayon: CL_RAYONS.get(clCle(o[k('Historique', 4)])) ?? 'autre',
        n: clNombre(o[k('Historique', 5)]),
      }])
      .filter(([cle]) => cle && cle !== '__proto__')),
  };
  return migrer(brut);
}
