// Écrans de Scorpion V1 : Lqadya (liste de courses), Masrouf (dépenses), Réglages.
import { lireCourses, setProduitsPerso } from './lib/courses.js';
import { RAYONS } from './lib/lexique.js';
import { lireOperations } from './lib/operations.js';
import { CATEGORIES, CATEGORIE, categoriser, apprendre, recategoriser, resumeParCategorie } from './lib/categories.js';
import { creerStore, exporter, importer, etatVide } from './lib/store.js';

function stockageDisponible() {
  try {
    localStorage.setItem('scorpion.test', '1');
    localStorage.removeItem('scorpion.test');
    return localStorage;
  } catch {
    const m = new Map(); // repli si le navigateur interdit le stockage : rien n'est gardé
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  }
}

const store = creerStore(stockageDisponible());
let etat = store.charger();
let onglet = 'courses';
let periode = null; // 'AAAA-MM' ou 'tout'
let partage = lirePartage();
let confirmerEffacement = false;
setProduitsPerso(etat.produitsPerso);

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const da = (n) => new Intl.NumberFormat('fr-DZ', { maximumFractionDigits: 2 }).format(n) + ' DA';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const MOIS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

function sauver() {
  store.sauver(etat);
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('vu');
  clearTimeout(toast.h);
  toast.h = setTimeout(() => t.classList.remove('vu'), 2600);
}

// Texte reçu par le bouton Partager d'Android (appli installée) : ?text=...
function lirePartage() {
  const p = new URLSearchParams(location.search);
  const t = [p.get('title'), p.get('text'), p.get('url')].filter(Boolean).join('\n').trim().slice(0, 200_000);
  if (t) history.replaceState(null, '', location.pathname);
  return t || null;
}

/* ---------- Liste de courses ---------- */

function libelleQte(a) {
  if (a.qte == null && !a.unite) return '';
  const q = a.qte == null ? '' : String(a.qte).replace('.', ',');
  return [q, a.unite].filter(Boolean).join(' ');
}

const TAILLE_MAX_SAISIE = 200_000; // un collage plus long est coupé : protège le téléphone

function ajouterArticles(texte) {
  texte = String(texte).slice(0, TAILLE_MAX_SAISIE);
  const lus = lireCourses(texte);
  let ajoutes = 0;
  for (const a of lus) {
    const deja = etat.articles.find((x) => !x.pris && (a.cle ? x.cle === a.cle : x.nom.toLowerCase() === a.nom.toLowerCase()));
    if (deja) {
      if (a.qte != null) { deja.qte = a.qte; deja.unite = a.unite; }
      if (a.detail) deja.detail = a.detail;
      continue;
    }
    etat.articles.push({ id: uid(), ...a, pris: false, ajoute: Date.now() });
    ajoutes++;
  }
  sauver();
  if (!lus.length) toast('Je n’ai trouvé aucun article.');
  else toast(`${ajoutes} article${ajoutes > 1 ? 's' : ''} ajouté${ajoutes > 1 ? 's' : ''} : ${lus.map((a) => a.nom).join(', ')}`);
  return lus.length;
}

function suggestions() {
  const dansListe = new Set(etat.articles.filter((a) => !a.pris).map((a) => a.cle || a.nom));
  return Object.entries(etat.historique)
    .filter(([k]) => !dansListe.has(k))
    .sort((a, b) => b[1].n - a[1].n)
    .slice(0, 8)
    .map(([k, v]) => ({ cle: k, ...v }));
}

function vueCourses() {
  const restants = etat.articles.filter((a) => !a.pris).length;
  const pris = etat.articles.length - restants;
  const groupes = {};
  for (const a of etat.articles) (groupes[a.rayon || 'autre'] ||= []).push(a);
  const sug = suggestions();
  return `
    ${partage ? `<div class="bandeau"><p><b>Texte partagé :</b> <span dir="auto">${esc(partage.slice(0, 280))}</span></p>
      <div class="rangee"><button data-action="partage-liste">Ajouter à la liste</button>
      <button class="second" data-action="partage-ops">Lire comme opérations</button>
      <button class="lien" data-action="partage-ignorer">Ignorer</button></div></div>` : ''}
    <div class="carte">
      <h2>Wach nchriw ? <small style="color:var(--doux);font-weight:400">· Qu’est-ce qu’on achète ?</small></h2>
      <form id="form-courses">
        <textarea id="saisie" dir="auto" placeholder="Ex. : جيب لي كوش pampers fi yedek, 2 khobz w hlib" aria-label="Articles à ajouter"></textarea>
        <div class="rangee" style="margin-top:8px"><span class="aide">Écrivez comme vous parlez, en arabe, darija ou français. Collez aussi un message WhatsApp.</span><button type="submit">Zid</button></div>
      </form>
      ${sug.length ? `<div class="puces" aria-label="Achats fréquents">${sug.map((s) => `<button class="puce" data-action="suggestion" data-cle="${esc(s.cle)}">+ ${esc(s.nom)}</button>`).join('')}</div>` : ''}
    </div>
    <div class="carte">
      ${etat.articles.length === 0 ? '<div class="vide">La liste est vide. Ajoutez un premier article ci-dessus.</div>' : ''}
      ${Object.keys(RAYONS).filter((r) => groupes[r]).map((r) => `
        <h3><span aria-hidden="true">${RAYONS[r].icon}</span>${esc(RAYONS[r].fr)} <span dir="rtl" style="font-weight:400">· ${esc(RAYONS[r].ar)}</span></h3>
        <ul class="liste">${groupes[r].sort((a, b) => a.pris - b.pris).map((a) => `
          <li class="${a.pris ? 'pris' : ''}">
            <input type="checkbox" class="case" data-action="cocher" data-id="${esc(a.id)}" ${a.pris ? 'checked' : ''} aria-label="Pris : ${esc(a.nom)}">
            <span class="nom" dir="auto">${esc(a.nom)}${a.ar && a.ar !== a.nom ? ` <span dir="rtl" style="color:var(--doux)">${esc(a.ar)}</span>` : ''}${a.detail ? `<small dir="auto">${esc(a.detail)}</small>` : ''}</span>
            ${libelleQte(a) ? `<span class="qte">${esc(libelleQte(a))}</span>` : ''}
            <button class="suppr" data-action="supprimer-article" data-id="${esc(a.id)}" aria-label="Retirer ${esc(a.nom)}">×</button>
          </li>`).join('')}</ul>`).join('')}
      ${pris ? `<div class="rangee" style="margin-top:10px"><span class="aide">${restants} à acheter, ${pris} pris</span><button class="second" data-action="vider-pris">Effacer les pris</button></div>` : ''}
    </div>`;
}

/* ---------- Dépenses ---------- */

function importerOperations(texte) {
  texte = String(texte).slice(0, TAILLE_MAX_SAISIE);
  const { operations, ignorees } = lireOperations(texte);
  const ids = new Set(etat.operations.map((o) => o.id));
  let nouvelles = 0;
  let doublons = 0;
  for (const op of operations) {
    if (ids.has(op.id)) { doublons++; continue; }
    etat.operations.push({ ...op, cat: categoriser(op, etat.memoire).cat });
    ids.add(op.id);
    nouvelles++;
  }
  etat.operations.sort((a, b) => (b.date + b.heure).localeCompare(a.date + a.heure));
  if (nouvelles) periode = operations[0].date.slice(0, 7);
  sauver();
  const parts = [`${nouvelles} opération${nouvelles > 1 ? 's' : ''} ajoutée${nouvelles > 1 ? 's' : ''}`];
  if (doublons) parts.push(`${doublons} déjà importée${doublons > 1 ? 's' : ''}`);
  if (ignorees.length) parts.push(`${ignorees.length} passage${ignorees.length > 1 ? 's' : ''} non compris`);
  toast(parts.join(', '));
  return { nouvelles, doublons, ignorees };
}

function moisDisponibles() {
  return [...new Set(etat.operations.map((o) => o.date.slice(0, 7)))].sort().reverse();
}

function nomMois(m) {
  const [a, mm] = m.split('-');
  return `${MOIS_FR[+mm - 1]} ${a}`;
}

function optionsCategories(choisie) {
  return CATEGORIES.map((c) => `<option value="${c.id}" ${c.id === choisie ? 'selected' : ''}>${c.icon} ${esc(c.fr)}</option>`).join('');
}

let derniersIgnores = [];

function vueDepenses() {
  const mois = moisDisponibles();
  if (!periode || (periode !== 'tout' && !mois.includes(periode))) periode = mois[0] || 'tout';
  const ops = etat.operations.filter((o) => periode === 'tout' || o.date.startsWith(periode));
  const r = resumeParCategorie(ops);
  const max = r.lignes[0]?.total || 1;
  return `
    <div class="carte">
      <h2>Zid les opérations <small style="color:var(--doux);font-weight:400">· BaridiMob, Edahabia</small></h2>
      <form id="form-ops">
        <textarea id="collage" placeholder="Copiez vos opérations depuis BaridiMob (ou le texte d’un SMS de la Poste), puis collez-les ici." aria-label="Opérations à importer" style="min-height:96px"></textarea>
        <div class="rangee" style="margin-top:8px"><span class="aide">Dans n’importe quel ordre. Les doublons sont ignorés.</span><button type="submit">Lire</button></div>
      </form>
      ${derniersIgnores.length ? `<details class="aide"><summary>${derniersIgnores.length} passage(s) non compris</summary>${derniersIgnores.map((t) => `<p dir="auto">${esc(t)}</p>`).join('')}<p>Il faut une date et un montant par opération.</p></details>` : ''}
    </div>
    ${etat.operations.length ? `
    <div class="rangee" style="margin-bottom:12px">
      <select id="periode" aria-label="Période">${mois.map((m) => `<option value="${esc(m)}" ${m === periode ? 'selected' : ''}>${esc(nomMois(m))}</option>`).join('')}<option value="tout" ${periode === 'tout' ? 'selected' : ''}>Toutes les opérations</option></select>
    </div>
    <div class="totaux">
      <div class="total sortie">Sorties<b>${da(r.sorties)}</b></div>
      <div class="total entree">Entrées<b>${da(r.entrees)}</b></div>
    </div>
    <div class="carte" style="margin-top:12px">
      <h2>Win rahom drahem ? <small style="color:var(--doux);font-weight:400">· Où part l’argent</small></h2>
      ${r.lignes.length ? r.lignes.map((l) => {
        const c = CATEGORIE[l.cat] || CATEGORIE.autres;
        return `<div class="barre"><div class="etiq"><span>${c.icon} ${esc(c.fr)}</span><b>${da(l.total)}</b></div><div class="fond"><div class="plein" style="width:${Math.max(3, (l.total / max) * 100)}%;background:${c.couleur}"></div></div></div>`;
      }).join('') : '<div class="vide">Aucune sortie sur cette période.</div>'}
    </div>
    <div class="carte">
      <h2>Opérations</h2>
      <p class="aide" style="margin-top:0">Changez la catégorie d’une ligne : Scorpion retient le libellé et l’applique aux opérations semblables, maintenant et aux prochains collages.</p>
      ${ops.map((o) => `
        <div class="op">
          <div><div class="lib" dir="auto">${esc(o.libelle)}</div><div class="date">${esc(o.date.split('-').reverse().join('/'))}${o.heure ? ' · ' + esc(o.heure) : ''}</div></div>
          <div class="mt ${o.montant < 0 ? 'neg' : 'pos'}">${o.montant > 0 ? '+' : '−'}${da(Math.abs(o.montant))}</div>
          <div class="actions" style="grid-column:1 / -1"><select data-action="categorie" data-id="${esc(o.id)}" aria-label="Catégorie">${optionsCategories(o.cat)}</select>
          <button class="suppr" data-action="supprimer-op" data-id="${esc(o.id)}" aria-label="Supprimer l’opération">×</button></div>
        </div>`).join('')}
    </div>` : '<div class="vide">Aucune opération pour l’instant.</div>'}
    <details class="carte">
      <summary>Catégories et fournisseurs</summary>
      <p class="aide">Ajoutez un mot du libellé (un commerçant, un fournisseur, un nom) et la catégorie à lui donner. Vos règles passent avant les règles intégrées.</p>
      <form id="form-regle" class="rangee" style="margin:8px 0">
        <input id="regle-mot" placeholder="Ex. : Superette Amine" dir="auto" aria-label="Mot du libellé">
        <select id="regle-cat" aria-label="Catégorie">${optionsCategories('courses')}</select>
        <button type="submit">+</button>
      </form>
      <ul class="liste">${etat.memoire.regles.map((r, i) => `<li><span class="nom" dir="auto">« ${esc(r.mot)} »</span><span class="qte">${CATEGORIE[r.cat]?.icon || ''} ${esc(CATEGORIE[r.cat]?.fr || r.cat)}</span><button class="suppr" data-action="supprimer-regle" data-i="${i}" aria-label="Supprimer la règle">×</button></li>`).join('')}</ul>
      ${Object.keys(etat.memoire.appris).length ? `<p class="aide">${Object.keys(etat.memoire.appris).length} libellé(s) appris à partir de vos corrections. <button class="lien" data-action="oublier-appris">Les oublier</button></p>` : ''}
    </details>`;
}

/* ---------- Réglages ---------- */

function vueReglages() {
  return `
    <div class="carte">
      <h2>Confidentialité</h2>
      <p>Scorpion garde tout sur ce téléphone. L’appli n’a aucune connexion vers une banque ni vers un serveur : elle ne peut rien envoyer, même par erreur.</p>
      <p class="aide">${etat.articles.length} article(s) dans la liste · ${etat.operations.length} opération(s) · ${etat.memoire.regles.length} règle(s)</p>
    </div>
    <div class="carte">
      <h2>Sauvegarder ou transférer</h2>
      <p class="aide" style="margin-top:0">Copiez ce texte pour le garder ou l’ouvrir sur un autre téléphone.</p>
      <textarea id="export" readonly style="min-height:80px;font-size:.75rem">${esc(exporter(etat))}</textarea>
      <div class="rangee" style="margin:8px 0 14px"><span></span><button class="second" data-action="copier-export">Copier</button></div>
      <p class="aide">Ou collez une sauvegarde puis importez-la (elle remplace les données actuelles).</p>
      <textarea id="import" style="min-height:60px;font-size:.75rem" aria-label="Sauvegarde à importer"></textarea>
      <div class="rangee" style="margin-top:8px"><span></span><button data-action="importer">Importer</button></div>
    </div>
    <div class="carte">
      <h2>Tout effacer</h2>
      <div class="rangee"><span class="aide">Liste, opérations et règles apprises.</span>
      <button class="${confirmerEffacement ? 'danger' : 'second'}" data-action="effacer">${confirmerEffacement ? 'Confirmer l’effacement' : 'Effacer'}</button></div>
    </div>
    <p class="aide" style="text-align:center">Scorpion V1 · données version ${esc(etat.version)}</p>`;
}

/* ---------- Rendu et actions ---------- */

function rendre() {
  $('#app').innerHTML = onglet === 'courses' ? vueCourses() : onglet === 'depenses' ? vueDepenses() : vueReglages();
  for (const b of document.querySelectorAll('.onglets button')) b.setAttribute('aria-selected', String(b.dataset.onglet === onglet));
}

document.addEventListener('submit', (e) => {
  e.preventDefault();
  if (e.target.id === 'form-courses') {
    const t = $('#saisie').value;
    if (t.trim() && ajouterArticles(t)) { rendre(); $('#saisie').focus(); }
  } else if (e.target.id === 'form-ops') {
    const t = $('#collage').value;
    if (!t.trim()) return;
    derniersIgnores = importerOperations(t).ignorees;
    rendre();
  } else if (e.target.id === 'form-regle') {
    const mot = $('#regle-mot').value.trim();
    if (!mot) return;
    etat.memoire.regles.push({ mot, cat: $('#regle-cat').value });
    etat.operations = recategoriser(etat.operations, etat.memoire);
    sauver();
    toast('Règle ajoutée et appliquée');
    rendre();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.target.id === 'saisie' && e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    e.target.form.requestSubmit();
  }
});

document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.dataset.action === 'cocher') {
    const a = etat.articles.find((x) => x.id === el.dataset.id);
    a.pris = el.checked;
    if (a.pris) {
      const k = a.cle || a.nom;
      const h = etat.historique[k] || { n: 0, nom: a.nom, cle: a.cle, rayon: a.rayon, ar: a.ar };
      h.n++;
      etat.historique[k] = h;
    }
    sauver();
    rendre();
  } else if (el.dataset.action === 'categorie') {
    const op = etat.operations.find((o) => o.id === el.dataset.id);
    const r = apprendre(etat.memoire, op, el.value, etat.operations);
    etat.memoire = r.memoire;
    etat.operations = r.operations;
    sauver();
    const semblables = r.semblables;
    toast(semblables > 0 ? `Retenu, et appliqué à ${semblables} opération(s) semblable(s)` : 'Retenu pour les prochaines fois');
    rendre();
  } else if (el.id === 'periode') {
    periode = el.value;
    rendre();
  }
});

document.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.onglet) {
    onglet = b.dataset.onglet;
    confirmerEffacement = false;
    rendre();
    window.scrollTo(0, 0);
    return;
  }
  const act = b.dataset.action;
  if (!act) return;
  if (act === 'supprimer-article') etat.articles = etat.articles.filter((a) => a.id !== b.dataset.id);
  else if (act === 'vider-pris') etat.articles = etat.articles.filter((a) => !a.pris);
  else if (act === 'suggestion') {
    const h = etat.historique[b.dataset.cle];
    etat.articles.push({ id: uid(), cle: h.cle || null, nom: h.nom, ar: h.ar, rayon: h.rayon || 'autre', qte: null, pris: false, ajoute: Date.now() });
  } else if (act === 'supprimer-op') etat.operations = etat.operations.filter((o) => o.id !== b.dataset.id);
  else if (act === 'supprimer-regle') {
    etat.memoire.regles.splice(+b.dataset.i, 1);
    etat.operations = recategoriser(etat.operations, etat.memoire);
  } else if (act === 'oublier-appris') {
    etat.memoire.appris = Object.create(null);
    etat.operations = recategoriser(etat.operations.map((o) => ({ ...o, manuel: false })), etat.memoire);
  } else if (act === 'partage-liste') {
    ajouterArticles(partage);
    partage = null;
  } else if (act === 'partage-ops') {
    derniersIgnores = importerOperations(partage).ignorees;
    partage = null;
    onglet = 'depenses';
  } else if (act === 'partage-ignorer') partage = null;
  else if (act === 'copier-export') {
    const t = $('#export');
    t.select();
    try { await navigator.clipboard.writeText(t.value); toast('Sauvegarde copiée'); } catch { document.execCommand('copy'); toast('Sauvegarde copiée'); }
    return;
  } else if (act === 'importer') {
    try {
      etat = importer($('#import').value);
      setProduitsPerso(etat.produitsPerso);
      toast('Sauvegarde importée');
    } catch (err) {
      toast(/^(Ce texte|Sauvegarde)/.test(err.message) ? err.message : 'Ce texte n’est pas une sauvegarde valide.');
      return;
    }
  } else if (act === 'effacer') {
    if (!confirmerEffacement) { confirmerEffacement = true; rendre(); return; }
    etat = etatVide();
    confirmerEffacement = false;
    toast('Tout est effacé');
  }
  sauver();
  rendre();
});

// Paquet Android : le texte reçu par le bouton Partager arrive ici.
window.scorpionPartage = (t) => {
  partage = String(t ?? '').trim().slice(0, 200_000) || null;
  onglet = 'courses';
  rendre();
  window.scrollTo(0, 0);
};

if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !window.SCORPION_FICHIER_UNIQUE) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

rendre();
