// Stockage sur le téléphone uniquement. Aucune donnée ne quitte l'appareil.
// V1 : localStorage. Plus tard : base chiffrée (SQLCipher via le paquet Android) derrière la même interface.
import { CATEGORIE, motRegleValide } from './categories.js';
import { RAYONS } from './lexique.js';

export const VERSION_DONNEES = 1;

export function etatVide() {
  return {
    version: VERSION_DONNEES,
    articles: [], // liste de courses
    historique: Object.create(null), // clé produit → nombre d'achats, pour les suggestions
    operations: [],
    memoire: { regles: [], appris: Object.create(null) },
    produitsPerso: {},
  };
}

// Toute donnée relue (stockage du téléphone ou sauvegarde collée) est traitée comme non fiable :
// chaque champ est vérifié, tronqué ou remplacé. Rien d'inattendu n'arrive jusqu'à l'affichage.
const LIMITES = { articles: 2000, operations: 20000, regles: 500, texte: 300 };
const sansProto = (o) => Object.assign(Object.create(null), o);
const texte = (v, max = LIMITES.texte) => (typeof v === 'string' ? v.slice(0, max) : '');
const nombre = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const liste = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);
const objet = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const cat = (v) => (typeof v === 'string' && Object.hasOwn(CATEGORIE, v) ? v : 'autres');
const rayon = (v) => (typeof v === 'string' && Object.hasOwn(RAYONS, v) ? v : 'autre');
let compteur = 0;
const idSur = (v) => (typeof v === 'string' && /^[a-z0-9]{1,40}$/.test(v) ? v : 'r' + Date.now().toString(36) + (compteur++).toString(36));

function article(a) {
  a = objet(a);
  return {
    id: idSur(a.id),
    cle: typeof a.cle === 'string' && /^[a-z_0-9]{1,40}$/.test(a.cle) ? a.cle : null,
    nom: texte(a.nom) || '?',
    ar: texte(a.ar) || undefined,
    detail: texte(a.detail) || undefined,
    rayon: rayon(a.rayon),
    qte: nombre(a.qte),
    unite: texte(a.unite, 20) || undefined,
    pris: a.pris === true,
    ajoute: nombre(a.ajoute) ?? Date.now(),
  };
}

function operation(o) {
  o = objet(o);
  const date = typeof o.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.date) ? o.date : null;
  const montant = nombre(o.montant);
  if (!date || montant == null) return null;
  return {
    id: texte(o.id, 600) || `${date}|${montant}|${Math.random()}`,
    date,
    heure: typeof o.heure === 'string' && /^\d{2}:\d{2}$/.test(o.heure) ? o.heure : '',
    libelle: texte(o.libelle) || 'Opération',
    montant,
    cat: cat(o.cat),
    manuel: o.manuel === true,
  };
}

export function migrer(etat) {
  const base = etatVide();
  if (!etat || typeof etat !== 'object' || Array.isArray(etat)) return base;
  const historique = sansProto({});
  for (const [k, h] of Object.entries(objet(etat.historique)).slice(0, LIMITES.articles)) {
    const a = article({ ...objet(h), id: 'h' });
    const n = nombre(objet(h).n);
    if (n != null && n > 0) historique[texte(k, 100)] = { n, nom: a.nom, cle: a.cle, rayon: a.rayon, ar: a.ar };
  }
  const memoire = objet(etat.memoire);
  const appris = sansProto({});
  for (const [k, v] of Object.entries(objet(memoire.appris)).slice(0, LIMITES.operations)) appris[texte(k)] = cat(v);
  return {
    version: VERSION_DONNEES,
    articles: liste(etat.articles, LIMITES.articles).map(article),
    historique,
    operations: liste(etat.operations, LIMITES.operations).map(operation).filter(Boolean),
    memoire: {
      regles: liste(memoire.regles, LIMITES.regles)
        .map((r) => ({ mot: texte(objet(r).mot, 100).trim(), cat: cat(objet(r).cat) }))
        .filter((r) => r.mot && motRegleValide(r.mot)), // purge les règles « 10000 », « 132 » des versions précédentes
      appris,
    },
    produitsPerso: {},
  };
}

export function creerStore(stockage, cle = 'scorpion.v1') {
  return {
    charger() {
      try {
        return migrer(JSON.parse(stockage.getItem(cle)));
      } catch {
        return etatVide();
      }
    },
    sauver(etat) {
      stockage.setItem(cle, JSON.stringify(etat));
    },
  };
}

export function exporter(etat) {
  return JSON.stringify({ app: 'scorpion', ...etat });
}

export const TAILLE_MAX_COLLAGE = 5_000_000; // 5 Mo : au-delà, on refuse (protège le téléphone)

export function importer(contenu) {
  if (typeof contenu !== 'string' || contenu.length > TAILLE_MAX_COLLAGE) throw new Error('Sauvegarde trop grande.');
  // Tolère un caractère invisible en tête (BOM) et un texte autour de la sauvegarde
  // (message transféré par WhatsApp ou par e-mail, avec une phrase avant ou après).
  const texte = contenu.trim(); // trim retire aussi le BOM
  const debut = texte.indexOf('{'), fin = texte.lastIndexOf('}');
  let d = null;
  for (const essai of [texte, debut >= 0 && fin > debut ? texte.slice(debut, fin + 1) : null]) {
    if (essai == null) continue;
    try { d = JSON.parse(essai); break; } catch { /* essai suivant */ }
  }
  if (!d || d.app !== 'scorpion') throw new Error('Ce texte n’est pas une sauvegarde Scorpion.');
  return migrer(d);
}
