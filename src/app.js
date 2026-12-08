// Écrans de Scorpion V1 : Lqadya (liste de courses), Masrouf (dépenses), Réglages, Signaler (retours).
import { lireCourses, setProduitsPerso, reconnaitre } from './lib/courses.js';
import { RAYONS } from './lib/lexique.js';
import { lireOperations } from './lib/operations.js';
import { CATEGORIES, CATEGORIE, motRegleValide, categoriser, apprendre, recategoriser, resumeParCategorie } from './lib/categories.js';
import { creerStore, exporter, importer, etatVide } from './lib/store.js';
import { TAILLES, lireTaille, choisirTaille } from './lib/affichage.js';
import { octetsVersBase64, base64VersOctets, XLSX_TAILLE_MAX } from './lib/xlsx.js';
import { exporterXlsx, importerXlsx, nomFichierXlsx, CL_TYPE_MIME } from './lib/classeur.js';
import { creerObservateur, resumerConstat, texteConstat, rapportRetour, appareilCourt, duree, TYPES_RETOUR, ECRANS, TAILLE_MAX_DESCRIPTION } from './lib/observateur.js';

const VERSION_APPLI = '1.2.4';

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

const stockage = stockageDisponible();
const store = creerStore(stockage);
const obs = creerObservateur(stockage); // métriques d'usage anonymes, sur ce téléphone seulement
let etat = store.charger();
let onglet = 'courses';
let periode = null; // 'AAAA-MM' ou 'tout'
let partage = lirePartage();
let confirmerEffacement = false;
let ecranAvantRetour = 'courses';
let retour = { type: 'bug', ecran: 'courses', description: '', joindre: true, rapport: null };
let taille = lireTaille(stockage);
let xlsxEnAttente = null; // sauvegarde Excel lue, en attente de confirmation avant de remplacer les données
appliquerTaille();
setProduitsPerso(etat.produitsPerso);
reconnaitreListe();

// Taille du texte : toute l'appli suit la taille de base posée sur <html>.
function appliquerTaille() {
  document.documentElement.dataset.taille = taille;
}

// Après un ajout au lexique, les articles déjà notés sans rayon sont reconnus à leur tour.
function reconnaitreListe() {
  let change = false;
  etat.articles = etat.articles.map((a) => { const r = reconnaitre(a); if (r !== a) change = true; return r; });
  for (const [k, h] of Object.entries(etat.historique)) {
    if (h.cle) continue;
    const r = reconnaitre(h);
    if (r === h) continue;
    delete etat.historique[k];
    const ex = etat.historique[r.cle];
    etat.historique[r.cle] = ex ? { ...ex, n: ex.n + h.n } : { n: h.n, nom: r.nom, cle: r.cle, rayon: r.rayon, ar: r.ar };
    change = true;
  }
  if (change) store.sauver(etat);
}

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
  if (!lus.length) { toast('Je n’ai trouvé aucun article.'); obs.evenement('courses-vide'); }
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
    ${obs.donnees.actif === null ? bandeauConsentement() : ''}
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
  const { operations, ignorees, motifs } = lireOperations(texte);
  for (let i = 0; i < motifs.sansDate; i++) obs.evenement('ops-sans-date');
  for (let i = 0; i < motifs.sansMontant; i++) obs.evenement('ops-sans-montant');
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
  if (ignorees.length) obs.evenement('ops-non-comprises');
  if (!operations.length) obs.evenement('ops-aucune');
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

function carteTaille() {
  const boutons = Object.entries(TAILLES).map(([id, t]) => `<button class="taille ${id === taille ? 'choisie' : ''}" data-action="taille" data-taille="${id}" aria-pressed="${id === taille}" style="font-size:${t.px}px"><span aria-hidden="true">Aa</span>${esc(t.nom)}</button>`).join('');
  return `
    <div class="carte">
      <h2>Taille du texte</h2>
      <div class="tailles" role="group" aria-label="Taille du texte">${boutons}</div>
      <p class="aide">Pour lire sans lunettes. Le choix est gardé sur ce téléphone et s’applique à toute l’appli.</p>
    </div>`;
}

function carteExcel() {
  const attente = xlsxEnAttente
    ? `<div class="alerte" role="alert" style="margin-top:12px">
        <p style="margin-top:0">Ce fichier contient ${xlsxEnAttente.articles.length} article(s), ${xlsxEnAttente.operations.length} opération(s) et ${xlsxEnAttente.memoire.regles.length} règle(s).
        <strong>Il remplacera toutes les données actuelles de Scorpion.</strong></p>
        <div class="pile"><button class="danger" data-action="xlsx-remplacer">Remplacer mes données</button><button class="second" data-action="xlsx-annuler">Annuler</button></div>
      </div>`
    : '';
  return `<div class="carte">
      <h2>Fichier Excel</h2>
      <p class="aide" style="margin-top:0">Enregistrez toutes vos données (liste, opérations, règles) dans un fichier .xlsx qui s’ouvre avec Excel, Google Sheets ou WPS. Vous pourrez le rouvrir ici plus tard, ou sur un autre téléphone.</p>
      <div class="pile"><button data-action="xlsx-enregistrer">💾 Enregistrer en Excel</button><button class="second" data-action="xlsx-ouvrir">📂 Ouvrir un fichier Excel</button></div>
      ${attente}
    </div>`;
}

function vueReglages() {
  return `${carteTaille()}
    <div class="carte">
      <h2>Confidentialité</h2>
      <p>Scorpion garde tout sur ce téléphone. L’appli n’a aucune connexion vers une banque ni vers un serveur : elle ne peut rien envoyer, même par erreur.</p>
      <p class="aide">${etat.articles.length} article(s) dans la liste · ${etat.operations.length} opération(s) · ${etat.memoire.regles.length} règle(s)</p>
    </div>
    ${carteExcel()}
    <div class="carte">
      <h2>Sauvegarder ou transférer</h2>
      <p class="aide" style="margin-top:0">Copiez ce texte pour le garder ou l’ouvrir sur un autre téléphone.</p>
      <textarea id="export" readonly style="min-height:80px;font-size:.75rem">${esc(exporter(etat))}</textarea>
      <div class="rangee" style="margin:8px 0 14px"><span></span><button class="second" data-action="copier-export">Copier</button></div>
      <p class="aide">Ou collez une sauvegarde puis importez-la (elle remplace les données actuelles).</p>
      <textarea id="import" style="min-height:60px;font-size:.75rem" aria-label="Sauvegarde à importer"></textarea>
      <div class="rangee" style="margin-top:8px"><span></span><button data-action="importer">Importer</button></div>
    </div>
    ${carteConstat()}
    <div class="carte">
      <h2>Tout effacer</h2>
      <div class="rangee"><span class="aide">Liste, opérations, règles apprises et constat d’usage.</span>
      <button class="${confirmerEffacement ? 'danger' : 'second'}" data-action="effacer">${confirmerEffacement ? 'Confirmer l’effacement' : 'Effacer'}</button></div>
    </div>
    <p class="aide" style="text-align:center">Scorpion ${VERSION_APPLI} · données version ${esc(etat.version)}</p>`;
}

/* ---------- Observateur d'usage et retours ---------- */

function bandeauConsentement() {
  return `<div class="bandeau">
    <p><b>Aider à améliorer Scorpion ?</b></p>
    <p class="aide" style="margin-top:0">Scorpion peut compter, sur ce téléphone seulement, vos clics, le temps passé sur chaque écran, la lenteur des actions et les erreurs.
    Jamais ce que vous écrivez : ni articles, ni montants, ni noms, ni messages. Rien n’est envoyé : vous pourrez joindre ces chiffres à un signalement, si vous le voulez.
    Modifiable dans Réglages.</p>
    <div class="rangee"><button data-action="constat-oui">Oui, compter</button><button class="second" data-action="constat-non">Non merci</button></div></div>`;
}

function carteConstat() {
  const actif = obs.actif();
  const r = resumerConstat(obs.donnees);
  const lignes = (xs, f) => xs.map((x) => `<li>${f(x)}</li>`).join('');
  return `
    <div class="carte" id="constat">
      <h2>Constat d’usage</h2>
      <label class="choix"><input type="checkbox" data-action="constat-actif" ${actif ? 'checked' : ''}> Compter l’usage (clics, temps, lenteurs, erreurs) sur ce téléphone</label>
      <p class="aide">Seulement des chiffres et des noms de boutons, jamais ce que vous écrivez. Rien ne quitte le téléphone sauf si vous le joignez à un signalement.</p>
      ${r.sessions || r.clics ? `
      <div class="chiffres">
        <div><b>${r.sessions}</b>visites</div><div><b>${esc(duree(r.tempsTotal))}</b>d’utilisation</div>
        <div><b>${r.clics}</b>actions</div><div><b>${esc(r.latenceMediane ?? '—')}</b>réaction médiane</div>
        <div><b>${r.actionsLentes}</b>actions lentes</div><div><b>${r.erreurs.reduce((s, e) => s + e.n, 0)}</b>erreurs</div>
      </div>
      ${r.ecrans.length ? `<h3>Temps par écran</h3><ul class="mesures">${lignes(r.ecrans, (e) => `<span>${esc(e.nom)}</span><span>${e.visites}× · ${esc(duree(e.ms))}</span>`)}</ul>` : ''}
      ${r.actions.length ? `<h3>Actions</h3><ul class="mesures">${lignes(r.actions.slice(0, 12), (a) => `<span>${esc(a.nom)}</span><span>${a.n}× · moy. ${a.moyenne} ms · max ${a.max} ms</span>`)}</ul>` : ''}
      ${r.repetes.length ? `<h3>Clics répétés</h3><ul class="mesures">${lignes(r.repetes, (x) => `<span>${esc(x.nom)}</span><span>${x.n}×</span>`)}</ul>` : ''}
      ${r.evenements.length ? `<h3>Événements</h3><ul class="mesures">${lignes(r.evenements, (x) => `<span>${esc(x.nom)}</span><span>${x.n}×</span>`)}</ul>` : ''}
      ${r.erreurs.length ? `<h3>Erreurs</h3><ul class="mesures">${lignes(r.erreurs, (e) => `<span>${esc(e.type)} ${esc(e.msg)} <small>${esc(e.ou)}</small></span><span>${e.n}×</span>`)}</ul>` : ''}
      <div class="rangee" style="margin-top:10px"><span class="aide">Depuis le ${esc(new Date(r.depuis).toLocaleDateString('fr-DZ'))}</span><button class="second" data-action="constat-zero">Remettre à zéro</button></div>`
      : `<p class="vide">${actif ? 'Rien de compté pour l’instant.' : 'Le comptage est désactivé.'}</p>`}
    </div>`;
}

function vueRetour() {
  const opt = (obj, choisi) => Object.entries(obj).map(([k, v]) => `<option value="${esc(k)}" ${k === choisi ? 'selected' : ''}>${esc(v)}</option>`).join('');
  return `
    <div class="carte">
      <h2>Signaler ou proposer</h2>
      <p class="aide" style="margin-top:0">Quelque chose ne marche pas, ou vous avez une idée ? Décrivez-la : Scorpion prépare un rapport que vous relisez, puis envoyez vous-même (WhatsApp, e-mail…).</p>
      <form id="form-retour">
        <div class="puces" role="radiogroup" aria-label="Type">${Object.entries(TYPES_RETOUR).map(([k, v]) => `<button type="button" class="puce ${retour.type === k ? 'choisie' : ''}" role="radio" aria-checked="${retour.type === k}" data-action="retour-type" data-type="${k}">${k === 'bug' ? '🐞' : '💡'} ${esc(v)}</button>`).join('')}</div>
        <label class="aide" for="retour-ecran" style="display:block;margin-top:10px">Écran concerné</label>
        <select id="retour-ecran">${opt({ courses: ECRANS.courses, depenses: ECRANS.depenses, reglages: ECRANS.reglages, autre: 'Autre' }, retour.ecran)}</select>
        <label class="aide" for="retour-description" style="display:block;margin-top:10px">${retour.type === 'bug' ? 'Ce qui s’est passé, et ce que vous attendiez' : 'Votre proposition'}</label>
        <textarea id="retour-description" dir="auto" maxlength="${TAILLE_MAX_DESCRIPTION}" placeholder="${retour.type === 'bug' ? 'Ex. : j’ai collé un SMS de la Poste, rien ne s’est ajouté.' : 'Ex. : pouvoir partager la liste avec ma femme.'}">${esc(retour.description)}</textarea>
        <p class="aide">N’écrivez pas de code secret ni de numéro de carte.</p>
        <label class="choix"><input type="checkbox" id="retour-joindre" ${retour.joindre && obs.actif() ? 'checked' : ''} ${obs.actif() ? '' : 'disabled'}> Joindre le constat d’usage (chiffres anonymes)${obs.actif() ? '' : ' · comptage désactivé'}</label>
        <div class="rangee" style="margin-top:10px"><button type="button" class="lien" data-action="retour-fermer">Annuler</button><button type="submit">Préparer le rapport</button></div>
      </form>
    </div>
    ${retour.rapport ? `
    <div class="carte" id="rapport">
      <h2>Rapport prêt</h2>
      <p class="aide" style="margin-top:0">Voici exactement ce qui sera partagé. Rien n’est envoyé tant que vous ne choisissez pas une appli.</p>
      <textarea id="rapport-texte" readonly style="min-height:200px;font-size:.78rem">${esc(retour.rapport)}</textarea>
      <div class="rangee" style="margin-top:8px"><button class="second" data-action="rapport-copier">Copier</button><button data-action="rapport-partager">Partager</button></div>
    </div>` : ''}`;
}

function lireFormRetour() {
  retour.ecran = $('#retour-ecran')?.value || retour.ecran;
  retour.description = ($('#retour-description')?.value ?? retour.description).slice(0, TAILLE_MAX_DESCRIPTION);
  const j = $('#retour-joindre');
  if (j && !j.disabled) retour.joindre = j.checked;
}

function preparerRapport() {
  lireFormRetour();
  obs.sauver();
  retour.rapport = rapportRetour({
    type: retour.type,
    ecran: retour.ecran,
    description: retour.description,
    constat: retour.joindre && obs.actif() ? texteConstat(resumerConstat(obs.donnees)) : null,
    appareil: appareilCourt(navigator.userAgent, screen.width, screen.height),
    date: Date.now(),
    version: `${VERSION_APPLI} (données v${etat.version})`,
  });
  obs.evenement('rapport-prepare');
}

async function copierTexte(t) {
  try { await navigator.clipboard.writeText(t); } catch {
    const z = document.createElement('textarea');
    z.value = t;
    document.body.append(z);
    z.select();
    document.execCommand('copy');
    z.remove();
  }
}

/* ---------- Fichier Excel ---------- */
const ANDROID = () => /ScorpionAndroid\//.test(navigator.userAgent);

// Android : la page passe le fichier à l'appli par une question (prompt) interceptée par MainActivity,
// qui ouvre le sélecteur de fichiers du téléphone. Aucune permission : l'utilisateur choisit l'endroit.
function enregistrerXlsx() {
  let octets;
  try { octets = exporterXlsx(etat, VERSION_APPLI); } catch { toast('Le fichier Excel n’a pas pu être préparé.'); return; }
  const nom = nomFichierXlsx();
  obs.evenement('xlsx-enregistre');
  if (ANDROID()) {
    if (window.prompt('scorpion:enregistrer:' + nom, octetsVersBase64(octets)) !== 'ok') toast('Enregistrement impossible sur ce téléphone.');
    return;
  }
  const lien = document.createElement('a');
  lien.href = URL.createObjectURL(new Blob([octets], { type: CL_TYPE_MIME }));
  lien.download = nom;
  document.body.append(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(lien.href), 10_000);
  toast(`Fichier ${nom} enregistré dans les téléchargements`);
}

function ouvrirXlsx() {
  if (ANDROID()) {
    if (window.prompt('scorpion:ouvrir', '') !== 'ok') toast('Ouverture impossible sur ce téléphone.');
    return;
  }
  const choix = document.createElement('input');
  choix.type = 'file';
  choix.accept = '.xlsx,' + CL_TYPE_MIME;
  choix.addEventListener('change', () => {
    const f = choix.files?.[0];
    if (!f) return;
    if (f.size > XLSX_TAILLE_MAX) { toast('Fichier trop grand (10 Mo au plus).'); return; }
    f.arrayBuffer().then((b) => lireFichierXlsx(new Uint8Array(b)), () => toast('Ce fichier n’a pas pu être lu.'));
  });
  choix.click();
}

function lireFichierXlsx(octets) {
  try {
    xlsxEnAttente = importerXlsx(octets);
  } catch (err) {
    xlsxEnAttente = null;
    obs.evenement('xlsx-refuse');
    toast(/^(Ce fichier|Fichier|Classeur)/.test(err?.message) ? err.message : 'Ce fichier n’est pas une sauvegarde Scorpion.');
    rendre();
    return;
  }
  onglet = 'reglages';
  rendre();
  $('[data-action="xlsx-remplacer"]')?.scrollIntoView({ block: 'center' });
}

// Android : réponses de MainActivity après le sélecteur de fichiers.
window.scorpionFichierEnregistre = (ok) => toast(ok === true ? 'Fichier Excel enregistré' : 'Enregistrement annulé');
window.scorpionFichierRecu = (b64) => {
  if (typeof b64 !== 'string' || !b64) { toast(b64 === '' ? 'Ouverture annulée' : 'Ce fichier n’a pas pu être lu.'); return; }
  if (b64 === 'trop-grand') { toast('Fichier trop grand (10 Mo au plus).'); return; }
  let octets;
  try { octets = base64VersOctets(b64); } catch { toast('Ce fichier n’a pas pu être lu.'); return; }
  lireFichierXlsx(octets);
};

// Partager : feuille de partage du téléphone. Le texte part seulement vers l'appli que l'utilisateur choisit.
async function partagerTexte(t) {
  if (/ScorpionAndroid\//.test(navigator.userAgent)) { // paquet Android : la vue web passe la main à Android
    location.href = 'scorpion://partager?t=' + encodeURIComponent(t);
    return 'partage';
  }
  if (navigator.share) {
    try { await navigator.share({ title: 'Scorpion · retour', text: t }); return 'partage'; } catch (e) { if (e?.name === 'AbortError') return 'annule'; }
  }
  await copierTexte(t);
  return 'copie';
}

/* ---------- Rendu et actions ---------- */

function rendre() {
  $('#app').innerHTML = onglet === 'courses' ? vueCourses() : onglet === 'depenses' ? vueDepenses() : onglet === 'retour' ? vueRetour() : vueReglages();
  for (const b of document.querySelectorAll('.onglets button')) b.setAttribute('aria-selected', String(b.dataset.onglet === onglet));
  obs.ecran(onglet);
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
    if (!motRegleValide(mot)) {
      obs.evenement('regle-refusee');
      toast('Écrivez un nom de commerçant ou de fournisseur, pas un montant. Pour ajouter des opérations, collez-les dans le cadre du haut.');
      return;
    }
    etat.memoire.regles.push({ mot, cat: $('#regle-cat').value });
    etat.operations = recategoriser(etat.operations, etat.memoire);
    sauver();
    toast('Règle ajoutée et appliquée');
    rendre();
  } else if (e.target.id === 'form-retour') {
    lireFormRetour();
    if (!retour.description.trim()) { toast('Décrivez en quelques mots, s’il vous plaît.'); $('#retour-description').focus(); return; }
    preparerRapport();
    rendre();
    $('#rapport')?.scrollIntoView({ behavior: 'smooth' });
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
  } else if (el.dataset.action === 'constat-actif') {
    obs.consentir(el.checked);
    toast(el.checked ? 'Comptage activé, sur ce téléphone seulement' : 'Comptage désactivé');
    rendre();
  } else if (el.id === 'retour-joindre' || el.id === 'retour-ecran') {
    lireFormRetour();
    retour.rapport = null;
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
    if (b.dataset.onglet === 'retour' && onglet !== 'retour') {
      ecranAvantRetour = onglet;
      retour = { type: 'bug', ecran: onglet === 'reglages' || onglet === 'depenses' ? onglet : 'courses', description: '', joindre: true, rapport: null };
    }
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
  else if (act === 'constat-oui' || act === 'constat-non') {
    obs.consentir(act === 'constat-oui');
    toast(act === 'constat-oui' ? 'Merci. Rien ne quitte le téléphone.' : 'Compris, rien ne sera compté.');
    rendre();
    return;
  } else if (act === 'constat-zero') {
    obs.reinitialiser();
    toast('Constat remis à zéro');
    rendre();
    return;
  } else if (act === 'retour-type') {
    lireFormRetour();
    retour.type = b.dataset.type === 'idee' ? 'idee' : 'bug';
    retour.rapport = null;
    rendre();
    return;
  } else if (act === 'retour-fermer') {
    onglet = ecranAvantRetour;
    rendre();
    return;
  } else if (act === 'rapport-copier') {
    await copierTexte(retour.rapport);
    toast('Rapport copié');
    return;
  } else if (act === 'rapport-partager') {
    const r = await partagerTexte(retour.rapport);
    if (r === 'copie') toast('Partage indisponible ici : rapport copié, collez-le dans un message.');
    return;
  }
  else if (act === 'xlsx-enregistrer') { enregistrerXlsx(); return; }
  else if (act === 'xlsx-ouvrir') { ouvrirXlsx(); return; }
  else if (act === 'xlsx-annuler') { xlsxEnAttente = null; rendre(); return; }
  else if (act === 'xlsx-remplacer') {
    if (!xlsxEnAttente) return;
    etat = xlsxEnAttente;
    xlsxEnAttente = null;
    setProduitsPerso(etat.produitsPerso);
    toast('Sauvegarde Excel importée');
  } else if (act === 'copier-export') {
    const t = $('#export');
    t.select();
    try { await navigator.clipboard.writeText(t.value); toast('Sauvegarde copiée'); } catch { document.execCommand('copy'); toast('Sauvegarde copiée'); }
    return;
  } else if (act === 'importer') {
    const texte = $('#import').value;
    if (!texte.trim()) {
      toast('Collez d’abord une sauvegarde dans le cadre au-dessus du bouton Importer.');
      obs.evenement('import-vide');
      $('#import').focus();
      return;
    }
    try {
      etat = importer(texte);
      setProduitsPerso(etat.produitsPerso);
      toast('Sauvegarde importée');
    } catch (err) {
      toast(/^(Ce texte|Sauvegarde)/.test(err.message) ? err.message : 'Ce texte n’est pas une sauvegarde valide.');
      obs.evenement('import-refuse');
      return;
    }
  } else if (act === 'taille') {
    taille = choisirTaille(stockage, b.dataset.taille);
    appliquerTaille();
    rendre();
    toast(`Taille du texte : ${TAILLES[taille].nom}`);
    return;
  } else if (act === 'effacer') {
    if (!confirmerEffacement) { confirmerEffacement = true; rendre(); return; }
    etat = etatVide();
    obs.oublier();
    confirmerEffacement = false;
    toast('Tout est effacé');
  }
  sauver();
  rendre();
});

// Paquet Android : le texte reçu par le bouton Partager arrive ici.
window.scorpionPartage = (t) => {
  partage = String(t ?? '').trim().slice(0, 200_000) || null;
  if (partage) obs.evenement('partage-recu');
  onglet = 'courses';
  rendre();
  window.scrollTo(0, 0);
};

if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !window.SCORPION_FICHIER_UNIQUE) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

/* ---------- Observateur : mesures prises autour des actions, sans rien lire de leur contenu ---------- */

// Nom d'une commande : seulement des identifiants écrits dans le code (onglet, data-action, id de formulaire ou de liste).
function nomCommande(cible, type) {
  if (type === 'submit') return cible.id ? 'envoi-' + cible.id.replace(/^form-/, '') : null;
  const el = cible.closest?.('button, input, select');
  if (!el || (type === 'click' && el.tagName !== 'BUTTON')) return null; // case, liste : comptées par « change »
  if (el.dataset.onglet) return 'onglet-' + el.dataset.onglet;
  if (el.dataset.action) return el.dataset.action;
  if (type === 'change' && el.id) return 'choix-' + el.id;
  return null; // bouton d'envoi : compté par l'envoi du formulaire
}

function mesurer(e) {
  if (!obs.actif()) return;
  const nom = nomCommande(e.target, e.type);
  if (!nom) return;
  if (e.type === 'click') obs.clic(nom);
  const debut = e.timeStamp > 0 && e.timeStamp <= performance.now() ? e.timeStamp : performance.now();
  // L'image suivante est dessinée après le travail de l'action : on mesure le temps jusqu'à elle.
  requestAnimationFrame(() => obs.action(nom, performance.now() - debut));
}
for (const t of ['click', 'submit', 'change']) document.addEventListener(t, mesurer, true);

window.addEventListener('error', (e) => obs.erreur({ type: e.error?.name, message: e.message, source: e.filename, ligne: e.lineno, colonne: e.colno }));
window.addEventListener('unhandledrejection', (e) => obs.erreur({ type: e.reason?.name || 'Promesse', message: e.reason?.message ?? '', source: '', ligne: 0, colonne: 0 }));
document.addEventListener('visibilitychange', () => (document.hidden ? obs.pause() : obs.reprise()));
window.addEventListener('pagehide', () => obs.sauver());
setInterval(() => obs.sauver(), 15_000);

obs.demarrer(onglet);
rendre();
