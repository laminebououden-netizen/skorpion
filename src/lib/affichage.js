// Réglages d'affichage propres à ce téléphone (hors sauvegarde : ce ne sont pas des données).
// Taille du texte : toute l'appli suit la taille de base choisie (les tailles du style sont en rem/em).

export const CLE_TAILLE = 'scorpion.affichage.taille';
export const TAILLES = {
  normale: { nom: 'Normale', px: 18 },
  grande: { nom: 'Grande', px: 20 },
  'tres-grande': { nom: 'Très grande', px: 23 },
};
export const TAILLE_DEFAUT = 'normale'; // 18 px : déjà plus grand que les 16 px des versions 1.0 à 1.2.2

export function lireTaille(stockage) {
  let t = null;
  try { t = stockage.getItem(CLE_TAILLE); } catch { /* stockage indisponible : taille par défaut */ }
  return Object.hasOwn(TAILLES, t ?? '') ? t : TAILLE_DEFAUT;
}

export function choisirTaille(stockage, t) {
  if (!Object.hasOwn(TAILLES, t ?? '')) return lireTaille(stockage);
  try { stockage.setItem(CLE_TAILLE, t); } catch { /* gardée pour cette visite seulement */ }
  return t;
}
