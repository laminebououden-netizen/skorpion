// Observateur d'usage : un constat objectif, à côté des retours des utilisateurs.
// Règles :
//  - il ne compte que des chiffres et des noms d'action fixés par le code (jamais ce que l'utilisateur écrit :
//    ni article, ni montant, ni libellé, ni SMS, ni texte partagé) ;
//  - tout reste sur le téléphone (clé de stockage à part, hors de la sauvegarde) ;
//  - rien n'est compté sans accord explicite, et l'accord se retire à tout moment ;
//  - le constat ne quitte le téléphone que si l'utilisateur le joint lui-même à un signalement qu'il partage.

export const VERSION_CONSTAT = 1;
export const ECRANS = { courses: 'Lqadya', depenses: 'Masrouf', reglages: 'Réglages', retour: 'Signaler' };
// Événements comptés (nombre seulement) : signes qu'une lecture ou une action n'a pas abouti.
export const EVENEMENTS = {
  'courses-vide': 'Phrase de courses sans article reconnu',
  'ops-non-comprises': 'Collage d’opérations avec passages non compris',
  'ops-aucune': 'Collage d’opérations sans aucune opération lue',
  'ops-sans-date': 'Passage d’opération sans date reconnue',
  'ops-sans-montant': 'Passage d’opération sans montant reconnu',
  'regle-refusee': 'Règle refusée (nombre ou montant au lieu d’un nom)',
  'import-refuse': 'Sauvegarde refusée (texte qui n’est pas une sauvegarde Scorpion)',
  'import-vide': 'Importer touché sans sauvegarde collée',
  'partage-recu': 'Texte reçu par Partager',
  'xlsx-enregistre': 'Sauvegarde Excel enregistrée',
  'xlsx-refuse': 'Fichier Excel refusé (pas une sauvegarde Scorpion ou abîmé)',
  'rapport-prepare': 'Signalement préparé',
};
export const TYPES_RETOUR = { bug: 'Dysfonctionnement', idee: 'Proposition' };
export const BORNES_LATENCE = [50, 100, 200, 500, 1000]; // ms ; dernière case : 1 s et plus

const MAX_ACTIONS = 80;
const MAX_ERREURS = 20;
const MAX_JOURS = 30;
const PAUSE_NOUVELLE_SESSION = 30 * 60_000; // 30 min d'absence = nouvelle visite
const PLAFOND_TEMPS = 30 * 60_000; // un écran laissé ouvert sans bouger ne compte pas plus de 30 min d'affilée
const NOM_ACTION = /^[a-z][a-z0-9-]{0,39}$/;
const SEUIL_REPETE = { clics: 3, ms: 1000 };

const tableNue = (o = {}) => Object.assign(Object.create(null), o);
const entierPos = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : 0);
const objetSur = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

export function constatVide(maintenant = Date.now()) {
  return {
    v: VERSION_CONSTAT,
    actif: null, // null : pas encore demandé ; true / false : réponse de l'utilisateur
    depuis: maintenant,
    sessions: 0,
    tempsTotal: 0,
    ecrans: tableNue(),
    actions: tableNue(),
    repetes: tableNue(),
    erreurs: [],
    evenements: tableNue(),
    jours: tableNue(),
  };
}

const histo = (h) => BORNES_LATENCE.map((_, i) => entierPos(Array.isArray(h) ? h[i] : 0)).concat(entierPos(Array.isArray(h) ? h[BORNES_LATENCE.length] : 0));

// Relit un constat stocké : tout champ inattendu est écarté (même règle que les sauvegardes).
export function nettoyerConstat(d, maintenant = Date.now()) {
  const c = constatVide(maintenant);
  d = objetSur(d);
  if (d.v !== VERSION_CONSTAT) return c;
  c.actif = d.actif === true ? true : d.actif === false ? false : null;
  c.depuis = entierPos(d.depuis) || maintenant;
  c.sessions = entierPos(d.sessions);
  c.tempsTotal = entierPos(d.tempsTotal);
  for (const [k, e] of Object.entries(objetSur(d.ecrans))) {
    if (Object.hasOwn(ECRANS, k)) c.ecrans[k] = { visites: entierPos(objetSur(e).visites), ms: entierPos(objetSur(e).ms) };
  }
  for (const [k, a] of Object.entries(objetSur(d.actions)).slice(0, MAX_ACTIONS)) {
    if (NOM_ACTION.test(k)) c.actions[k] = { n: entierPos(objetSur(a).n), ms: entierPos(objetSur(a).ms), max: entierPos(objetSur(a).max), h: histo(objetSur(a).h) };
  }
  for (const [k, n] of Object.entries(objetSur(d.repetes)).slice(0, MAX_ACTIONS)) if (NOM_ACTION.test(k)) c.repetes[k] = entierPos(n);
  for (const [k, n] of Object.entries(objetSur(d.evenements))) if (Object.hasOwn(EVENEMENTS, k)) c.evenements[k] = entierPos(n);
  c.erreurs = (Array.isArray(d.erreurs) ? d.erreurs : []).slice(0, MAX_ERREURS).map((e) => ({
    ...nettoyerErreur(objetSur(e)), n: entierPos(objetSur(e).n) || 1, dernier: entierPos(objetSur(e).dernier),
  }));
  for (const [k, j] of Object.entries(objetSur(d.jours)).slice(-MAX_JOURS)) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(k)) c.jours[k] = { s: entierPos(objetSur(j).s), c: entierPos(objetSur(j).c), e: entierPos(objetSur(j).e), ms: entierPos(objetSur(j).ms) };
  }
  return c;
}

// Une erreur JavaScript peut citer une donnée (« ... 'Superette Amine' ... »). On ne garde que sa forme :
// type, message sans passages entre guillemets, sans chiffres, sans lettres arabes, et l'endroit du code.
export function nettoyerMessage(m) {
  return String(m ?? '')
    .slice(0, 500)
    .replace(/(["'`«“‘])[^"'`»”’]*["'`»”’]/g, '…')
    .replace(/\d+/g, '#')
    .replace(/[^A-Za-z#.,:;()_\- …]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}

export function nettoyerErreur({ type, message, source, ligne, colonne } = {}) {
  const fichier = String(source ?? '').split(/[?#]/)[0].split(/[/\\]/).filter(Boolean).pop() || '';
  return {
    type: typeof type === 'string' && /^[A-Za-z]{1,30}$/.test(type) ? type : 'Error',
    msg: nettoyerMessage(message),
    ou: `${/^[A-Za-z0-9_.-]{1,40}$/.test(fichier) ? fichier : '?'}:${entierPos(ligne)}:${entierPos(colonne)}`,
  };
}

const jourDe = (t) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function creerObservateur(stockage, { maintenant = () => Date.now(), cle = 'scorpion.constat' } = {}) {
  let d;
  try {
    d = nettoyerConstat(JSON.parse(stockage.getItem(cle)), maintenant());
  } catch {
    d = constatVide(maintenant());
  }
  let ecranCourant = null;
  let debutEcran = null; // null : appli cachée ou observateur inactif
  let enPauseDepuis = null;
  let sessionOuverte = false;
  let derniersClics = { nom: null, t: [] };

  const jour = () => {
    const k = jourDe(maintenant());
    if (!d.jours[k]) {
      d.jours[k] = { s: 0, c: 0, e: 0, ms: 0 };
      const ks = Object.keys(d.jours).sort();
      for (const vieux of ks.slice(0, Math.max(0, ks.length - MAX_JOURS))) delete d.jours[vieux];
    }
    return d.jours[k];
  };

  function cloturer() {
    if (debutEcran == null || !ecranCourant) return;
    const t = maintenant();
    const ms = Math.min(Math.max(0, t - debutEcran), PLAFOND_TEMPS);
    (d.ecrans[ecranCourant] ||= { visites: 0, ms: 0 }).ms += ms;
    d.tempsTotal += ms;
    jour().ms += ms;
    debutEcran = t;
  }

  function ouvrirSession() {
    if (!d.actif) return;
    d.sessions++;
    jour().s++;
    sessionOuverte = true;
  }

  const obs = {
    get donnees() { return d; },
    actif: () => d.actif === true,

    consentir(oui) {
      cloturer();
      d.actif = oui === true;
      if (d.actif) {
        if (!sessionOuverte) ouvrirSession();
        if (ecranCourant) {
          (d.ecrans[ecranCourant] ||= { visites: 0, ms: 0 }).visites++;
          debutEcran = maintenant();
        }
      } else debutEcran = null;
      obs.sauver();
    },

    demarrer(ecran) {
      if (!sessionOuverte) ouvrirSession();
      obs.ecran(ecran);
    },

    ecran(nom) {
      if (!Object.hasOwn(ECRANS, nom)) return;
      if (nom === ecranCourant && debutEcran != null) return;
      cloturer();
      ecranCourant = nom;
      if (!d.actif) return;
      (d.ecrans[nom] ||= { visites: 0, ms: 0 }).visites++;
      debutEcran = maintenant();
    },

    // Appli cachée (autre appli, écran éteint) : le temps ne compte plus.
    pause() {
      cloturer();
      debutEcran = null;
      enPauseDepuis = maintenant();
      obs.sauver();
    },

    reprise() {
      if (!d.actif) return;
      if (enPauseDepuis != null && maintenant() - enPauseDepuis > PAUSE_NOUVELLE_SESSION) ouvrirSession();
      enPauseDepuis = null;
      debutEcran = maintenant();
    },

    // nom : identifiant d'action fixé par le code (data-action, onglet, formulaire). latence en ms.
    action(nom, latence) {
      if (!d.actif || !NOM_ACTION.test(String(nom))) return;
      if (!d.actions[nom] && Object.keys(d.actions).length >= MAX_ACTIONS) return;
      const a = (d.actions[nom] ||= { n: 0, ms: 0, max: 0, h: histo() });
      const ms = Math.min(entierPos(latence), 60_000);
      a.n++;
      a.ms += ms;
      a.max = Math.max(a.max, ms);
      const i = BORNES_LATENCE.findIndex((b) => ms < b);
      a.h[i === -1 ? BORNES_LATENCE.length : i]++;
      jour().c++;
    },

    // Clics répétés sur la même commande en moins d'une seconde : souvent le signe que rien ne s'est passé.
    clic(nom, t = maintenant()) {
      if (!d.actif || !NOM_ACTION.test(String(nom))) return false;
      if (derniersClics.nom !== nom) derniersClics = { nom, t: [] };
      derniersClics.t = derniersClics.t.filter((x) => t - x < SEUIL_REPETE.ms).concat(t);
      if (derniersClics.t.length === SEUIL_REPETE.clics) {
        if (d.repetes[nom] || Object.keys(d.repetes).length < MAX_ACTIONS) d.repetes[nom] = (d.repetes[nom] || 0) + 1;
        return true;
      }
      return false;
    },

    erreur(e) {
      if (!d.actif) return;
      const n = nettoyerErreur(e);
      const deja = d.erreurs.find((x) => x.type === n.type && x.msg === n.msg && x.ou === n.ou);
      if (deja) { deja.n++; deja.dernier = maintenant(); } else {
        d.erreurs.push({ ...n, n: 1, dernier: maintenant() });
        if (d.erreurs.length > MAX_ERREURS) d.erreurs.sort((a, b) => b.dernier - a.dernier).length = MAX_ERREURS;
      }
      jour().e++;
    },

    evenement(nom) {
      if (!d.actif || !Object.hasOwn(EVENEMENTS, nom)) return;
      d.evenements[nom] = (d.evenements[nom] || 0) + 1;
    },

    sauver() {
      cloturer();
      try { stockage.setItem(cle, JSON.stringify(d)); } catch { /* stockage plein : le constat n'est pas essentiel */ }
    },

    reinitialiser() {
      const actif = d.actif;
      d = constatVide(maintenant());
      d.actif = actif;
      sessionOuverte = false;
      ouvrirSession();
      if (ecranCourant && d.actif) { d.ecrans[ecranCourant] = { visites: 1, ms: 0 }; debutEcran = maintenant(); }
      obs.sauver();
    },

    oublier() {
      d = constatVide(maintenant());
      ecranCourant = null;
      debutEcran = null;
      sessionOuverte = false;
      try { stockage.removeItem(cle); } catch { /* rien */ }
    },
  };
  return obs;
}

/* ---------- Lecture du constat ---------- */

function medianeHisto(h) {
  const total = h.reduce((s, x) => s + x, 0);
  if (!total) return null;
  let cumul = 0;
  for (let i = 0; i < h.length; i++) {
    cumul += h[i];
    if (cumul >= total / 2) return i < BORNES_LATENCE.length ? `< ${BORNES_LATENCE[i]} ms` : '≥ 1 s';
  }
  return null;
}

export function resumerConstat(d) {
  const actions = Object.entries(d.actions)
    .map(([nom, a]) => ({ nom, n: a.n, moyenne: a.n ? Math.round(a.ms / a.n) : 0, max: a.max, mediane: medianeHisto(a.h), lentes: a.h[a.h.length - 1] + a.h[a.h.length - 2] }))
    .sort((a, b) => b.n - a.n);
  const clics = actions.reduce((s, a) => s + a.n, 0);
  const toutes = BORNES_LATENCE.map((_, i) => 0).concat(0);
  for (const a of Object.values(d.actions)) a.h.forEach((x, i) => { toutes[i] += x; });
  return {
    depuis: d.depuis,
    sessions: d.sessions,
    tempsTotal: d.tempsTotal,
    clics,
    latenceMediane: medianeHisto(toutes),
    actionsLentes: toutes[toutes.length - 1] + toutes[toutes.length - 2], // 500 ms et plus
    ecrans: Object.keys(ECRANS).filter((k) => d.ecrans[k]).map((k) => ({ id: k, nom: ECRANS[k], visites: d.ecrans[k].visites, ms: d.ecrans[k].ms }))
      .sort((a, b) => b.ms - a.ms),
    actions,
    repetes: Object.entries(d.repetes).map(([nom, n]) => ({ nom, n })).sort((a, b) => b.n - a.n),
    erreurs: [...d.erreurs].sort((a, b) => b.n - a.n),
    evenements: Object.keys(EVENEMENTS).filter((k) => d.evenements[k]).map((k) => ({ id: k, nom: EVENEMENTS[k], n: d.evenements[k] })),
    jours: Object.entries(d.jours).sort(([a], [b]) => a.localeCompare(b)).map(([jour, j]) => ({ jour, ...j })),
  };
}

export function duree(ms) {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}

const dateCourte = (t) => {
  const d = new Date(t);
  return `${jourDe(t)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

// Le constat en texte simple : c'est exactement ce qui est joint à un signalement.
export function texteConstat(r) {
  const l = [
    `Depuis : ${dateCourte(r.depuis)}`,
    `Visites : ${r.sessions} · Temps d’utilisation : ${duree(r.tempsTotal)} · Actions : ${r.clics}`,
    `Temps de réaction médian : ${r.latenceMediane ?? '—'} · Actions lentes (≥ 500 ms) : ${r.actionsLentes}`,
  ];
  if (r.ecrans.length) l.push('Écrans : ' + r.ecrans.map((e) => `${e.nom} ${e.visites}× ${duree(e.ms)}`).join(' · '));
  if (r.actions.length) l.push('Actions les plus utilisées : ' + r.actions.slice(0, 8).map((a) => `${a.nom} ${a.n}× (moy. ${a.moyenne} ms, max ${a.max} ms)`).join(' · '));
  const lentes = r.actions.filter((a) => a.max >= 500).sort((a, b) => b.max - a.max).slice(0, 5);
  if (lentes.length) l.push('Actions les plus lentes : ' + lentes.map((a) => `${a.nom} max ${a.max} ms`).join(' · '));
  if (r.repetes.length) l.push('Clics répétés (3 en 1 s) : ' + r.repetes.map((x) => `${x.nom} ${x.n}×`).join(' · '));
  if (r.evenements.length) l.push('Événements : ' + r.evenements.map((e) => `${e.nom} ${e.n}×`).join(' · '));
  l.push(r.erreurs.length ? `Erreurs (${r.erreurs.reduce((s, e) => s + e.n, 0)}) :` : 'Erreurs : aucune');
  for (const e of r.erreurs.slice(0, 10)) l.push(`  ${e.type} ${e.msg ? '« ' + e.msg + ' » ' : ''}à ${e.ou} · ${e.n}×`);
  return l.join('\n');
}

export const TAILLE_MAX_DESCRIPTION = 2000;

// Appareil : seulement le système et le navigateur en version majeure, et la taille d'écran.
export function appareilCourt(ua = '', largeur = 0, hauteur = 0) {
  ua = String(ua);
  const android = ua.match(/Android (\d+)/);
  const ios = ua.match(/OS (\d+)_\d+.* like Mac OS X/);
  const sys = android ? `Android ${android[1]}` : ios ? `iOS ${ios[1]}` : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'inconnu';
  const nav = ua.match(/(Firefox|Chrome|Version)\/(\d+)/);
  const apk = /ScorpionAndroid\/[\d.]+/.exec(ua);
  return [sys, apk ? `appli ${apk[0].replace('ScorpionAndroid/', 'Android ')}` : nav ? `${nav[1] === 'Version' ? 'Safari' : nav[1]} ${nav[2]}` : null, `écran ${entierPos(largeur)}×${entierPos(hauteur)}`]
    .filter(Boolean).join(' · ');
}

export function rapportRetour({ type, ecran, description, constat, appareil, date, version }) {
  const desc = String(description ?? '').trim().slice(0, TAILLE_MAX_DESCRIPTION);
  return [
    'Scorpion · retour utilisateur',
    `Type : ${TYPES_RETOUR[type] || TYPES_RETOUR.bug}`,
    `Écran : ${ECRANS[ecran] || 'Autre'}`,
    `Date : ${dateCourte(date)}`,
    `Version : ${version}`,
    `Appareil : ${appareil}`,
    '',
    'Description :',
    desc || '(aucune)',
    ...(constat ? ['', '--- Constat d’usage (chiffres anonymes, sans contenu) ---', constat] : []),
  ].join('\n');
}
