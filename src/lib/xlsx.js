// Classeur Excel (.xlsx) écrit et relu sans aucune dépendance.
// Un .xlsx est un zip de fichiers XML. Écriture : zip sans compression (Excel, Google Sheets, WPS et LibreOffice
// l'ouvrent). Lecture : zip sans compression ou compressé (« deflate », ce qu'écrit Excel), décompresseur intégré.
// Tout fichier relu est non fiable : tailles plafonnées (fichier, décompression, nombre de feuilles et de lignes),
// formules jamais calculées (seule la valeur déjà enregistrée est lue), texte toujours traité comme du texte.
// Les noms sont préfixés « xl » : la version fichier unique met tous les modules dans un même espace.

export const XLSX_TAILLE_MAX = 10_000_000; // 10 Mo de fichier
const XL_DECOMP_MAX = 60_000_000; // 60 Mo une fois décompressé, toutes parties confondues (anti « bombe zip »)
const XL_ENTREES_MAX = 300;
const XL_LIGNES_MAX = 25_000;
const XL_COLONNES_MAX = 50;

/* ---------- Cellules ---------- */

// Texte qu'un tableur pourrait prendre pour une formule (=, +, -, @, tabulation, retour) : précédé d'une apostrophe.
const XL_FORMULE = /^[=+\-@\t\r]/;
export function xlNeutraliser(s) {
  return XL_FORMULE.test(s) ? "'" + s : s;
}
export function xlRestaurer(s) {
  return s.length > 1 && s[0] === "'" && XL_FORMULE.test(s.slice(1)) ? s.slice(1) : s;
}

// Caractères interdits en XML (contrôles, U+FFFE/FFFF) et moitiés de caractères isolées : retirés.
const XL_INTERDITS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;
function xlEchapper(s) {
  return s.replace(XL_INTERDITS, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function xlColonne(i) {
  let s = '';
  for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
  return s;
}
function xlIndiceColonne(lettres) {
  let n = 0;
  for (const c of lettres) n = n * 26 + (c.charCodeAt(0) - 64);
  return n - 1;
}

/* ---------- Zip ---------- */

const XL_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function xlCrc32(o) {
  let c = 0xffffffff;
  for (let i = 0; i < o.length; i++) c = XL_CRC[(c ^ o[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function xlZip(fichiers) { // [{ nom, donnees: Uint8Array }] → Uint8Array (sans compression)
  const enc = new TextEncoder();
  const locaux = [], centraux = [];
  let decalage = 0;
  const DATE = ((2026 - 1980) << 9) | (1 << 5) | 1, HEURE = 0;
  for (const f of fichiers) {
    const nom = enc.encode(f.nom), d = f.donnees, crc = xlCrc32(d);
    const l = new DataView(new ArrayBuffer(30));
    l.setUint32(0, 0x04034b50, true); l.setUint16(4, 20, true); l.setUint16(6, 0x0800, true); l.setUint16(8, 0, true);
    l.setUint16(10, HEURE, true); l.setUint16(12, DATE, true); l.setUint32(14, crc, true);
    l.setUint32(18, d.length, true); l.setUint32(22, d.length, true); l.setUint16(26, nom.length, true); l.setUint16(28, 0, true);
    locaux.push(new Uint8Array(l.buffer), nom, d);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
    c.setUint16(10, 0, true); c.setUint16(12, HEURE, true); c.setUint16(14, DATE, true); c.setUint32(16, crc, true);
    c.setUint32(20, d.length, true); c.setUint32(24, d.length, true); c.setUint16(28, nom.length, true);
    c.setUint32(42, decalage, true);
    centraux.push(new Uint8Array(c.buffer), nom);
    decalage += 30 + nom.length + d.length;
  }
  const tailleCentrale = centraux.reduce((s, p) => s + p.length, 0);
  const fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true); fin.setUint16(8, fichiers.length, true); fin.setUint16(10, fichiers.length, true);
  fin.setUint32(12, tailleCentrale, true); fin.setUint32(16, decalage, true);
  const parties = [...locaux, ...centraux, new Uint8Array(fin.buffer)];
  const sortie = new Uint8Array(parties.reduce((s, p) => s + p.length, 0));
  let p = 0;
  for (const x of parties) { sortie.set(x, p); p += x.length; }
  return sortie;
}

// Décompresseur « deflate » (RFC 1951), d'après le principe de puff (zlib). Sortie plafonnée.
const XL_LBASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const XL_LEXT = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const XL_DBASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const XL_DEXT = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const XL_ORDRE = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

function xlHuffman(longueurs) {
  const compte = new Uint16Array(16), offs = new Uint16Array(16), symboles = new Uint16Array(longueurs.length);
  for (const l of longueurs) compte[l]++;
  compte[0] = 0;
  for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + compte[i - 1];
  for (let s = 0; s < longueurs.length; s++) if (longueurs[s]) symboles[offs[longueurs[s]]++] = s;
  return { compte, symboles };
}

export function xlInflate(src, max = XL_DECOMP_MAX) {
  let pos = 0, bit = 0, n = 0, sortie = new Uint8Array(Math.min(max, Math.max(1024, src.length * 4)));
  const casse = () => { throw new Error('Fichier abîmé.'); };
  const bits = (k) => {
    let v = 0;
    for (let i = 0; i < k; i++) {
      if (pos >= src.length) casse();
      v |= ((src[pos] >> bit) & 1) << i;
      if (++bit === 8) { bit = 0; pos++; }
    }
    return v;
  };
  const ecrire = (o) => {
    if (n >= sortie.length) {
      if (n >= max) throw new Error('Fichier trop grand une fois ouvert.');
      const plus = new Uint8Array(Math.min(max, sortie.length * 2));
      plus.set(sortie);
      sortie = plus;
    }
    sortie[n++] = o;
  };
  const decoder = (h) => {
    let code = 0, premier = 0, indice = 0;
    for (let l = 1; l < 16; l++) {
      code |= bits(1);
      const c = h.compte[l];
      if (code - c < premier) return h.symboles[indice + (code - premier)];
      indice += c; premier = (premier + c) << 1; code <<= 1;
    }
    return casse();
  };
  let fixes = null;
  let dernier;
  do {
    dernier = bits(1);
    const type = bits(2);
    if (type === 0) {
      if (bit) { bit = 0; pos++; }
      if (pos + 4 > src.length) casse();
      const len = src[pos] | (src[pos + 1] << 8), nlen = src[pos + 2] | (src[pos + 3] << 8);
      if (len !== (~nlen & 0xffff)) casse();
      pos += 4;
      if (pos + len > src.length) casse();
      for (let i = 0; i < len; i++) ecrire(src[pos + i]);
      pos += len;
      continue;
    }
    let lit, dist;
    if (type === 1) {
      if (!fixes) {
        const l = new Array(288).fill(8, 0, 144).fill(9, 144, 256).fill(7, 256, 280).fill(8, 280, 288);
        fixes = [xlHuffman(l), xlHuffman(new Array(30).fill(5))];
      }
      [lit, dist] = fixes;
    } else if (type === 2) {
      const nlit = bits(5) + 257, ndist = bits(5) + 1, ncode = bits(4) + 4;
      if (nlit > 286 || ndist > 30) casse();
      const lc = new Array(19).fill(0);
      for (let i = 0; i < ncode; i++) lc[XL_ORDRE[i]] = bits(3);
      const hc = xlHuffman(lc), longueurs = [];
      while (longueurs.length < nlit + ndist) {
        const s = decoder(hc);
        if (s < 16) longueurs.push(s);
        else {
          let r, v = 0;
          if (s === 16) { if (!longueurs.length) casse(); v = longueurs[longueurs.length - 1]; r = 3 + bits(2); }
          else if (s === 17) r = 3 + bits(3);
          else r = 11 + bits(7);
          if (longueurs.length + r > nlit + ndist) casse();
          while (r--) longueurs.push(v);
        }
      }
      lit = xlHuffman(longueurs.slice(0, nlit));
      dist = xlHuffman(longueurs.slice(nlit));
    } else casse();
    for (;;) {
      const s = decoder(lit);
      if (s < 256) ecrire(s);
      else if (s === 256) break;
      else {
        const i = s - 257;
        if (i >= 29) casse();
        const len = XL_LBASE[i] + bits(XL_LEXT[i]);
        const ds = decoder(dist);
        if (ds >= 30) casse();
        const d = XL_DBASE[ds] + bits(XL_DEXT[ds]);
        if (d > n) casse();
        for (let k = 0; k < len; k++) ecrire(sortie[n - d]);
      }
    }
  } while (!dernier);
  return sortie.slice(0, n);
}

function xlDezip(o) { // Uint8Array → Map(nom → Uint8Array)
  const v = new DataView(o.buffer, o.byteOffset, o.byteLength);
  let fin = -1;
  for (let i = o.length - 22; i >= Math.max(0, o.length - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { fin = i; break; }
  if (fin < 0) throw new Error('Ce fichier n’est pas un classeur Excel (.xlsx).');
  const nb = v.getUint16(fin + 10, true);
  let p = v.getUint32(fin + 16, true);
  if (nb > XL_ENTREES_MAX) throw new Error('Classeur trop compliqué.');
  const dec = new TextDecoder();
  const fichiers = new Map();
  let total = 0;
  for (let k = 0; k < nb; k++) {
    if (p + 46 > o.length || v.getUint32(p, true) !== 0x02014b50) throw new Error('Fichier abîmé.');
    const methode = v.getUint16(p + 10, true), taille = v.getUint32(p + 20, true), tailleOuverte = v.getUint32(p + 24, true);
    const ln = v.getUint16(p + 28, true), le = v.getUint16(p + 30, true), lc = v.getUint16(p + 32, true), local = v.getUint32(p + 42, true);
    const nom = dec.decode(o.subarray(p + 46, p + 46 + ln));
    p += 46 + ln + le + lc;
    if (local + 30 > o.length || v.getUint32(local, true) !== 0x04034b50) throw new Error('Fichier abîmé.');
    const debut = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    if (debut + taille > o.length) throw new Error('Fichier abîmé.');
    if (!/^(\[Content_Types\]\.xml|_rels\/\.rels|xl\/workbook\.xml|xl\/_rels\/workbook\.xml\.rels|xl\/sharedStrings\.xml|xl\/worksheets\/[^/]+\.xml)$/.test(nom)) continue;
    const brut = o.subarray(debut, debut + taille);
    let d;
    if (methode === 0) d = brut;
    else if (methode === 8) d = xlInflate(brut, Math.min(XL_DECOMP_MAX - total, tailleOuverte > 0 ? tailleOuverte + 1 : XL_DECOMP_MAX));
    else throw new Error('Classeur enregistré dans un format non pris en charge.');
    total += d.length;
    if (total > XL_DECOMP_MAX) throw new Error('Fichier trop grand une fois ouvert.');
    fichiers.set(nom, d);
  }
  return fichiers;
}

/* ---------- Écriture du classeur ---------- */

const XL_ENTETE = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const XL_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const XL_NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

function xlCellule(valeur, ref, style) {
  const s = style ? ` s="${style}"` : '';
  if (typeof valeur === 'number' && Number.isFinite(valeur)) return `<c r="${ref}"${s}><v>${valeur}</v></c>`;
  if (typeof valeur === 'boolean') return `<c r="${ref}"${s} t="b"><v>${valeur ? 1 : 0}</v></c>`;
  if (valeur == null || valeur === '') return '';
  const t = xlEchapper(xlNeutraliser(String(valeur)).slice(0, 32_000));
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${t}</t></is></c>`;
}

function xlFeuille({ lignes, largeurs = [], entete = true }) {
  const cols = largeurs.length
    ? '<cols>' + largeurs.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('') + '</cols>'
    : '';
  const fige = entete ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : '';
  const corps = lignes.map((l, i) => `<row r="${i + 1}">` + l.map((v, j) => xlCellule(v, xlColonne(j) + (i + 1), entete && i === 0 ? 1 : 0)).join('') + '</row>').join('');
  return `${XL_ENTETE}<worksheet xmlns="${XL_NS}" xmlns:r="${XL_NS_R}">${fige}${cols}<sheetData>${corps}</sheetData></worksheet>`;
}

// feuilles : [{ nom, lignes: [[valeur]], largeurs?: [nombre], entete?: booléen }] → Uint8Array (.xlsx)
export function ecrireClasseur(feuilles) {
  const enc = new TextEncoder();
  const f = (nom, texte) => ({ nom, donnees: enc.encode(texte) });
  const noms = feuilles.map((x) => xlEchapper(String(x.nom).replace(/[\[\]:*?/\\]/g, '').slice(0, 31) || 'Feuille'));
  return xlZip([
    f('[Content_Types].xml', `${XL_ENTETE}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      + '<Default Extension="xml" ContentType="application/xml"/>'
      + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
      + feuilles.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
      + '</Types>'),
    f('_rels/.rels', `${XL_ENTETE}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
      + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
    f('xl/workbook.xml', `${XL_ENTETE}<workbook xmlns="${XL_NS}" xmlns:r="${XL_NS_R}"><sheets>`
      + noms.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>'),
    f('xl/_rels/workbook.xml.rels', `${XL_ENTETE}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
      + feuilles.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
      + `<Relationship Id="rId${feuilles.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    f('xl/styles.xml', `${XL_ENTETE}<styleSheet xmlns="${XL_NS}">`
      + '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
      + '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
      + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
      + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
      + '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>'
      + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
      + '</styleSheet>'),
    ...feuilles.map((x, i) => f(`xl/worksheets/sheet${i + 1}.xml`, xlFeuille(x))),
  ]);
}

/* ---------- Lecture du classeur ---------- */

function xlTexteXml(s) {
  return s.replace(/&(#x[0-9a-fA-F]{1,6}|#[0-9]{1,7}|lt|gt|amp|quot|apos);/g, (_, e) => {
    if (e[0] === '#') {
      const c = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return c > 0 && c <= 0x10ffff && !(c >= 0xd800 && c <= 0xdfff) ? String.fromCodePoint(c) : '';
    }
    return { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[e];
  });
}
const xlAttr = (attrs, nom) => {
  const m = new RegExp(`(?:^|\\s)${nom}\\s*=\\s*("([^"]*)"|'([^']*)')`).exec(attrs);
  return m ? xlTexteXml(m[2] ?? m[3]) : null;
};
// Les préfixes d'espace de noms des balises (<x:row>) sont retirés ; ceux des attributs (r:id) restent.
const xlSansPrefixe = (xml) => xml.replace(/<(\/?)[A-Za-z_][\w.-]*:/g, '<$1');
// Texte d'un élément de chaîne : tous les <t>, sans la prononciation (<rPh>).
const xlTextes = (xml) => {
  let s = '';
  for (const m of xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>|<t\b[^>]*\/>/g)) s += xlTexteXml(m[1] ?? '');
  return s;
};

function xlLireFeuille(xml, partagees) {
  const lignes = [];
  for (const r of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    if (lignes.length >= XL_LIGNES_MAX) break;
    const num = parseInt(xlAttr(r[1], 'r'), 10);
    const indice = Number.isInteger(num) && num > 0 && num <= XL_LIGNES_MAX ? num - 1 : lignes.length;
    const ligne = [];
    let col = 0;
    for (const c of (r[2] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = xlAttr(c[1], 'r');
      const m = ref && /^([A-Z]{1,3})\d*$/.exec(ref);
      if (m) col = xlIndiceColonne(m[1]);
      if (col >= XL_COLONNES_MAX) continue;
      const t = xlAttr(c[1], 't'), contenu = c[2] || '';
      const v = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(contenu);
      let valeur = null;
      if (t === 'inlineStr') valeur = xlTextes((/<is\b[^>]*>([\s\S]*?)<\/is>/.exec(contenu) || [])[1] || '');
      else if (t === 's') valeur = v ? partagees[parseInt(v[1], 10)] ?? null : null;
      else if (t === 'str') valeur = v ? xlTexteXml(v[1]) : null; // résultat d'une formule : jamais recalculée
      else if (t === 'b') valeur = v ? v[1].trim() === '1' : null;
      else if (t === 'e') valeur = null;
      else if (v) { const n = Number(v[1]); valeur = Number.isFinite(n) ? n : null; }
      if (typeof valeur === 'string') valeur = xlRestaurer(valeur.slice(0, 32_000));
      if (valeur !== null && valeur !== '') ligne[col] = valeur;
      col++;
    }
    while (lignes.length < indice) lignes.push([]);
    lignes[indice] = Array.from(ligne, (x) => x ?? null);
  }
  return lignes;
}

// Uint8Array (.xlsx) → [{ nom, lignes: [[texte | nombre | booléen | null]] }]
export function lireClasseur(octets) {
  if (!(octets instanceof Uint8Array)) throw new Error('Ce fichier n’est pas un classeur Excel (.xlsx).');
  if (octets.length > XLSX_TAILLE_MAX) throw new Error('Fichier trop grand (10 Mo au plus).');
  const fichiers = xlDezip(octets);
  const dec = new TextDecoder();
  const lire = (nom) => (fichiers.has(nom) ? xlSansPrefixe(dec.decode(fichiers.get(nom))) : null);
  const classeur = lire('xl/workbook.xml');
  if (!classeur) throw new Error('Ce fichier n’est pas un classeur Excel (.xlsx).');
  const liens = new Map();
  for (const m of (lire('xl/_rels/workbook.xml.rels') || '').matchAll(/<Relationship\b([^>]*)>/g)) {
    const id = xlAttr(m[1], 'Id'), cible = xlAttr(m[1], 'Target');
    if (id && cible) liens.set(id, cible.replace(/^\/?(xl\/)?/, 'xl/'));
  }
  const partagees = [];
  for (const m of (lire('xl/sharedStrings.xml') || '').matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>|<si\b[^>]*\/>/g)) {
    partagees.push(xlTextes(m[1] || ''));
    if (partagees.length > XL_LIGNES_MAX * XL_COLONNES_MAX) break;
  }
  const feuilles = [];
  for (const m of classeur.matchAll(/<sheet\b([^>]*)>/g)) {
    const nom = xlAttr(m[1], 'name'), cible = liens.get(xlAttr(m[1], 'r:id') ?? '');
    const xml = cible ? lire(cible) : null;
    if (nom != null && xml) feuilles.push({ nom, lignes: xlLireFeuille(xml, partagees) });
  }
  return feuilles;
}

/* ---------- Base64 (passage entre la page et Android) ---------- */

export function octetsVersBase64(o) {
  let s = '';
  for (let i = 0; i < o.length; i += 0x8000) s += String.fromCharCode.apply(null, o.subarray(i, i + 0x8000));
  return btoa(s);
}
export function base64VersOctets(b) {
  const s = atob(String(b).replace(/[^A-Za-z0-9+/=]/g, ''));
  const o = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i);
  return o;
}
