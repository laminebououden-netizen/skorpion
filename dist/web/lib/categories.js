// Catégories des opérations et apprentissage sur le téléphone.
// Ordre de priorité : règles de l'utilisateur > libellés appris > règles intégrées > défaut.
import { normalize } from './normalize.js';
import { cleLibelle } from './operations.js';

export const CATEGORIES = [
  { id: 'courses', fr: 'Courses', dz: 'Lqadya', icon: '🛒', couleur: '#2f855a' },
  { id: 'energie', fr: 'Électricité, gaz, eau', dz: 'Draw w lma', icon: '💡', couleur: '#b7791f' },
  { id: 'telephone', fr: 'Téléphone, internet', dz: 'Flexy w net', icon: '📱', couleur: '#2b6cb0' },
  { id: 'transport', fr: 'Transport, carburant', dz: 'Transport', icon: '🚕', couleur: '#6b46c1' },
  { id: 'sante', fr: 'Santé', dz: 'Sa7a', icon: '💊', couleur: '#c53030' },
  { id: 'logement', fr: 'Logement', dz: 'Dar', icon: '🏠', couleur: '#975a16' },
  { id: 'enfants', fr: 'Enfants, école', dz: 'Drari w lekol', icon: '🎒', couleur: '#d53f8c' },
  { id: 'restaurant', fr: 'Restaurant, café', dz: 'Makla barra', icon: '🍽️', couleur: '#dd6b20' },
  { id: 'habits', fr: 'Habits', dz: 'Lebsa', icon: '👕', couleur: '#319795' },
  { id: 'especes', fr: 'Retraits d’espèces', dz: 'Drahem f yed', icon: '💵', couleur: '#4a5568' },
  { id: 'virements', fr: 'Virements envoyés', dz: 'Transfert', icon: '↗️', couleur: '#718096' },
  { id: 'frais', fr: 'Frais bancaires', dz: 'Frais', icon: '🏦', couleur: '#a0aec0' },
  { id: 'entrees', fr: 'Entrées d’argent', dz: 'Dkhoul', icon: '⬇️', couleur: '#38a169' },
  { id: 'autres', fr: 'Autres', dz: 'Wa7dokhrin', icon: '•', couleur: '#94a3b8' },
];

export const CATEGORIE = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

// [mot du libellé, catégorie]. Le premier mot trouvé l'emporte.
export const REGLES_INTEGREES = [
  ['frais', 'frais'], ['commission', 'frais'], ['cotisation carte', 'frais'], ['agios', 'frais'],
  ['retrait', 'especes'], ['gab', 'especes'], ['dab', 'especes'], ['سحب', 'especes'],
  ['sonelgaz', 'energie'], ['seaal', 'energie'], ['ade ', 'energie'], ['algerienne des eaux', 'energie'], ['naftogaz', 'energie'], ['سونلغاز', 'energie'],
  ['djezzy', 'telephone'], ['mobilis', 'telephone'], ['ooredoo', 'telephone'], ['algerie telecom', 'telephone'], ['idoom', 'telephone'], ['flexy', 'telephone'], ['recharge', 'telephone'], ['4g', 'telephone'],
  ['naftal', 'transport'], ['carburant', 'transport'], ['station', 'transport'], ['yassir', 'transport'], ['heetch', 'transport'], ['taxi', 'transport'], ['sntf', 'transport'], ['etusa', 'transport'], ['metro', 'transport'], ['tramway', 'transport'], ['air algerie', 'transport'], ['autoroute', 'transport'], ['vignette', 'transport'],
  ['pharmacie', 'sante'], ['pharma', 'sante'], ['clinique', 'sante'], ['laboratoire', 'sante'], ['labo', 'sante'], ['medecin', 'sante'], ['dr ', 'sante'], ['cabinet', 'sante'], ['optique', 'sante'], ['صيدلية', 'sante'],
  ['loyer', 'logement'], ['location', 'logement'], ['syndic', 'logement'], ['opgi', 'logement'], ['aadl', 'logement'], ['quincaillerie', 'logement'],
  ['ecole', 'enfants'], ['creche', 'enfants'], ['librairie', 'enfants'], ['papeterie', 'enfants'], ['jouet', 'enfants'],
  ['restaurant', 'restaurant'], ['resto', 'restaurant'], ['pizzeria', 'restaurant'], ['cafe', 'restaurant'], ['cafeteria', 'restaurant'], ['fast food', 'restaurant'], ['patisserie', 'restaurant'], ['glacier', 'restaurant'], ['yassir food', 'restaurant'],
  ['boutique', 'habits'], ['vetement', 'habits'], ['chaussure', 'habits'], ['lc waikiki', 'habits'], ['zara', 'habits'], ['defacto', 'habits'], ['mode', 'habits'],
  ['superette', 'courses'], ['supérette', 'courses'], ['uno', 'courses'], ['ardis', 'courses'], ['carrefour', 'courses'], ['numidis', 'courses'], ['hypermarche', 'courses'], ['supermarche', 'courses'], ['epicerie', 'courses'], ['alimentation', 'courses'], ['boulangerie', 'courses'], ['boucherie', 'courses'], ['marche', 'courses'], ['fruits', 'courses'], ['legumes', 'courses'], ['hanout', 'courses'], ['حانوت', 'courses'], ['مواد غذائية', 'courses'],
  ['virement', 'virements'], ['transfert', 'virements'], ['envoi', 'virements'], ['تحويل', 'virements'],
];

function contientMot(texte, mot) {
  const m = normalize(mot);
  if (m.endsWith(' ')) return (' ' + texte + ' ').includes(' ' + m);
  if (/^[a-z0-9 ]+$/.test(m)) return new RegExp(`(^|[^a-z0-9])${m.replace(/ /g, '\\s+')}([^a-z0-9]|$)`).test(texte);
  return texte.includes(m);
}

// Un mot de règle doit désigner un commerçant ou un fournisseur : au moins deux lettres
// une fois retirés les nombres, montants et devises (« 10000 », « 132 », « 1 500,00 DA » sont refusés).
export function motRegleValide(mot) {
  const reste = normalize(mot).replace(/[\d\s.,'’+-]+/g, ' ').replace(/(^|\s)(da|dzd|dinars?|دج|دينار)(?=\s|$)/g, ' ');
  return (reste.match(/\p{L}/gu) || []).length >= 2;
}

// memoire = { regles: [{ mot, cat }], appris: { cleLibelle: cat } }
export function categoriser(op, memoire = {}) {
  const t = normalize(op.libelle);
  for (const r of memoire.regles || []) if (contientMot(t, r.mot)) return { cat: r.cat, source: 'regle' };
  const cle = cleLibelle(op.libelle);
  const appris = memoire.appris && Object.hasOwn(memoire.appris, cle) ? memoire.appris[cle] : null;
  if (appris) return { cat: appris, source: 'appris' };
  if (op.montant > 0) return { cat: 'entrees', source: 'defaut' };
  for (const [mot, cat] of REGLES_INTEGREES) if (contientMot(t, mot)) return { cat, source: 'integre' };
  return { cat: 'autres', source: 'defaut' };
}

// L'utilisateur change la catégorie d'une opération : on retient son libellé
// et on l'applique aux opérations semblables qui n'ont pas été choisies à la main.
export function apprendre(memoire, op, cat, operations) {
  const cle = cleLibelle(op.libelle);
  const appris = Object.assign(Object.create(null), memoire.appris || {});
  appris[cle] = cat;
  const suivante = { ...memoire, appris };
  let semblables = 0;
  const modifiees = operations.map((o) => {
    if (o.id === op.id) return { ...o, cat, manuel: true };
    if (!o.manuel && o.cat !== cat && cleLibelle(o.libelle) === cle) {
      semblables++;
      return { ...o, cat };
    }
    return o;
  });
  return { memoire: suivante, operations: modifiees, semblables };
}

export function recategoriser(operations, memoire) {
  return operations.map((o) => (o.manuel ? o : { ...o, cat: categoriser(o, memoire).cat }));
}

export function resumeParCategorie(operations) {
  const parCat = new Map();
  let sorties = 0;
  let entrees = 0;
  for (const o of operations) {
    if (o.montant < 0) {
      sorties += -o.montant;
      parCat.set(o.cat, (parCat.get(o.cat) || 0) - o.montant);
    } else entrees += o.montant;
  }
  const lignes = [...parCat.entries()].map(([cat, total]) => ({ cat, total })).sort((a, b) => b.total - a.total);
  return { sorties, entrees, lignes };
}
