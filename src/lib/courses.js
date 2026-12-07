// Lecture d'une phrase de courses en darija / français / arabe mélangés.
// « جيب لي كوش pampers fi yedek » → [{ nom: 'Couches', qte: null, rayon: 'bebe' }]
import { normalize, skeleton, tokens, isArabicWord } from './normalize.js';
import { PRODUITS } from './lexique.js';

// Mots qui ne désignent pas un produit : demandes, politesse, liaisons.
const VIDES = new Set(`
jib jibli jibi jibilna jiblna jibna jibou jiblia ajib ijib dji djib ramene ramène prends prend achete achète acheter
chri echri echrili chrili ichri nechri n9edi neqdi 9adi qadi
li lia liya lina ya ou wela ola fi f m3ak ma3ak m3k yeddek yedek idek fyedek
3afak 3fak afak svp stp please plz merci saha sa7a sahit barak
kho khoya khouya oukhti okhti ukhti mama yemma baba bba hbibi habibti
lazem lazm n7tajou ne7tajou nehtajou besoin bghit bghina habit habina rana rani
de du des la le les un une d l' d' et aussi encore zid ta3 nta3 dyal dial ntaa pour avec
w wa و ou
جيب جيبلي جيبي جيبلنا اجيب شري اشري شريلي نشري لي ليا لينا في فيدك يدك معاك عافاك
خويا ختي يما بابا لازم نحتاجو بغيت راني رانا تاع نتاع ديال زيد كيما
`.trim().split(/\s+/).map(normalize));

const NOMBRES = {
  wahed: 1, wa7ed: 1, wahda: 1, wa7da: 1, 'واحد': 1, 'وحدة': 1, 'واحدة': 1,
  zouj: 2, zoudj: 2, zoj: 2, jouj: 2, 'زوج': 2, 'جوج': 2, deux: 2, zouz: 2,
  tlata: 3, tleta: 3, 'ثلاثه': 3, 'تلاته': 3, trois: 3,
  arb3a: 4, arba: 4, 'اربعه': 4, quatre: 4,
  khamsa: 5, '5amsa': 5, 'خمسه': 5, cinq: 5,
  setta: 6, 'سته': 6, six: 6, 'دزينه': 12, douzaine: 12, dzina: 12,
  nos: 0.5, nouss: 0.5, 'نص': 0.5, demi: 0.5,
};

const UNITES = {
  kg: 'kg', kilo: 'kg', kilos: 'kg', kilou: 'kg', 'كيلو': 'kg', 'كغ': 'kg',
  g: 'g', gr: 'g', gramme: 'g', grammes: 'g', 'غرام': 'g',
  l: 'L', litre: 'L', litres: 'L', litr: 'L', 'لتر': 'L', 'ليترو': 'L', litrou: 'L',
  bouteille: 'bouteille', bouteilles: 'bouteille', 'قارعه': 'bouteille', 'قرعه': 'bouteille', '9ar3a': 'bouteille', kar3a: 'bouteille',
  paquet: 'paquet', paquets: 'paquet', bakiya: 'paquet', bakia: 'paquet', 'باكيه': 'paquet', 'باكيا': 'paquet', 'باكيات': 'paquet', bakiyat: 'paquet',
  boite: 'boîte', boites: 'boîte', 'علبه': 'boîte', 'علب': 'boîte', '3olba': 'boîte', 'بوط': 'boîte',
  sachet: 'sachet', sachets: 'sachet', sachi: 'sachet', 'ساشي': 'sachet',
  pack: 'pack', fardeau: 'pack', 'باك': 'pack',
};

// Index du lexique : expressions exactes (1 à 3 mots) et squelettes de mots isolés.
const EXACT = new Map();
const SQUELETTES = new Map();
for (const p of PRODUITS) {
  for (const v of [p.fr, p.ar, ...p.variantes]) {
    const n = normalize(v);
    EXACT.set(n, p);
    if (!n.includes(' ') && n.length >= 4) {
      const s = skeleton(n);
      if (s.length >= 3 && !SQUELETTES.has(s)) SQUELETTES.set(s, p);
    }
  }
}

let produitsPerso = new Map(); // appris de l'utilisateur : mot → produit
export function setProduitsPerso(map) {
  produitsPerso = new Map(Object.entries(map || {}));
}

function chercherProduit(mot) {
  if (produitsPerso.has(mot)) return produitsPerso.get(mot);
  if (EXACT.has(mot)) return EXACT.get(mot);
  // « الحليب », « lhlib », « el hlib » : article arabe ou darija collé
  if (isArabicWord(mot)) {
    for (const pre of ['ال', 'و', 'وال', 'بال', 'لل']) {
      if (mot.startsWith(pre) && mot.length - pre.length >= 2 && EXACT.has(mot.slice(pre.length))) {
        return EXACT.get(mot.slice(pre.length));
      }
    }
  } else if (/^(el|l)[a-z0-9]{3,}/.test(mot)) {
    const sans = mot.replace(/^(el|l)/, '');
    if (EXACT.has(sans)) return EXACT.get(sans);
  }
  if (mot.length >= 4 && !/^\d+$/.test(mot)) {
    const s = skeleton(mot);
    if (s.length >= 3 && SQUELETTES.has(s)) return SQUELETTES.get(s);
  }
  return null;
}

function lireQuantite(mot) {
  const m = mot.match(/^(\d+(?:[.,]\d+)?)([a-z؀-ۿ]*)$/);
  if (m) {
    const unite = m[2] ? UNITES[m[2]] : undefined;
    if (m[2] && !unite) return null;
    return { qte: parseFloat(m[1].replace(',', '.')), unite };
  }
  if (mot in NOMBRES) return { qte: NOMBRES[mot] };
  return null;
}

// Retire les en-têtes des messages copiés depuis WhatsApp ou Messenger.
function nettoyerLigne(ligne) {
  return ligne
    .replace(/^\s*\[?\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?,?\s+\d{1,2}:\d{2}(?::\d{2})?\]?\s*(?:-\s*)?[^:]{1,40}:\s+/, '')
    .replace(/^\s*(?:[-*•·–]|\d+[.)])\s+/, '');
}

// Découpe le texte en morceaux : une ligne, une virgule, « w », « و », « et », « + ».
function morceaux(texte) {
  const out = [];
  for (const ligne of String(texte).split(/\r?\n/)) {
    const propre = nettoyerLigne(ligne);
    for (const bout of propre.split(/[,;+،؛\/]|\s(?:w|wa|et|ou|و)\s/i)) {
      if (bout.trim()) out.push(bout);
    }
  }
  return out;
}

const PICTOS = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\u200d\ufe0f\u20e3]/gu;

// Un article déjà dans la liste (ou l'historique) et lu avant un ajout au lexique :
// s'il correspond maintenant à un seul produit connu, il prend son nom, sa traduction et son rayon.
export function reconnaitre(a) {
  if (!a || a.cle) return a;
  const lus = lireCourses(a.nom);
  if (lus.length !== 1 || !lus[0].cle || lus[0].detail) return a;
  const p = lus[0];
  return { ...a, cle: p.cle, nom: p.nom, ar: p.ar, rayon: p.rayon };
}

export function lireCourses(texte) {
  const articles = [];
  for (const bout of morceaux(texte)) {
    // Emojis et symboles seuls ne sont pas des articles : « 😭 », « 👍🏽 », « ❤️ ».
    const mots = tokens(bout.replace(PICTOS, ' ')).filter((m) => /[\p{L}\p{N}]/u.test(m)).flatMap((m) => {
      // « 2kg » ok ; « 2khobz » → « 2 » + « khobz »
      const x = m.match(/^(\d+(?:[.,]\d+)?)([a-z؀-ۿ]{3,})$/);
      if (x && !UNITES[x[2]] && !VIDES.has(m) && !chercherProduit(m) && chercherProduit(x[2])) return [x[1], x[2]];
      return [m];
    });
    let qte = null;
    let unite;
    let courant = null; // article en cours dans ce morceau
    const inconnus = [];
    const fermer = (garderQte = false) => {
      if (courant && courant.qte == null && qte != null && !garderQte) {
        courant.qte = qte; // « حليب جوج » : la quantité vient après le produit
        if (unite) courant.unite = unite;
        qte = null;
        unite = undefined;
      }
      if (courant) {
        if (inconnus.length) courant.detail = inconnus.join(' ');
        articles.push(courant);
      } else if (inconnus.length) {
        articles.push({ cle: null, nom: inconnus.join(' '), rayon: 'autre', qte, unite });
      }
      courant = null;
      inconnus.length = 0;
      if (!garderQte) {
        qte = null;
        unite = undefined;
      }
    };
    for (let i = 0; i < mots.length; i++) {
      const mot = mots[i];
      // expressions de 3 puis 2 mots (« pomme de terre », « lait bebe »)
      let p = null;
      let pris = 1;
      for (const n of [3, 2]) {
        if (i + n <= mots.length) {
          const expr = mots.slice(i, i + n).join(' ');
          if (EXACT.has(expr) || produitsPerso.has(expr)) {
            p = produitsPerso.get(expr) || EXACT.get(expr);
            pris = n;
            break;
          }
        }
      }
      if (!p) {
        const q = lireQuantite(mot);
        if (q) {
          qte = q.qte;
          if (q.unite) unite = q.unite;
          continue;
        }
        if (UNITES[mot]) {
          if (courant && !courant.unite && qte == null) courant.unite = UNITES[mot];
          else unite = UNITES[mot];
          continue;
        }
        if (VIDES.has(mot)) continue;
        p = chercherProduit(mot);
      }
      i += pris - 1;
      if (p) {
        if (courant && courant.cle === p.key) continue; // « كوش pampers » = un seul article
        if (courant) fermer(true); // une quantité en attente va au nouveau produit
        courant = { cle: p.key, nom: p.fr, ar: p.ar, rayon: p.rayon, qte, unite };
        qte = null;
        unite = undefined;
      } else {
        inconnus.push(mots[i]);
      }
    }
    fermer();
  }
  return articles;
}
