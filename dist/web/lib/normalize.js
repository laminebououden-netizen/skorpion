// Normalisation du texte mélangé darija / français / arabe (lettres arabes et latines).
// Sert à comparer des mots, jamais à afficher : on garde toujours le texte de l'utilisateur.

const ARABIC_DIGITS = /[٠-٩۰-۹]/g;

export function toLatinDigits(s) {
  return String(s ?? '').replace(ARABIC_DIGITS, (d) => {
    const c = d.charCodeAt(0);
    return String(c >= 0x06f0 ? c - 0x06f0 : c - 0x0660);
  });
}

export function normalize(s) {
  return toLatinDigits(s)
    .replace(/ | /g, ' ')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // accents latins
    .replace(/[ً-ٰٟـ]/g, '') // tachkil et tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/،/g, ',')
    .replace(/؛/g, ';')
    .replace(/؟/g, '?')
    .replace(/[’`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function isArabicWord(w) {
  return /[؀-ۿ]/.test(w);
}

// Squelette d'un mot latin (arabizi ou français) : sans voyelles ni lettres doublées.
// « khobz », « khoubz », « 5obz » donnent le même squelette.
export function skeleton(word) {
  let w = normalize(word);
  if (isArabicWord(w)) {
    return w.replace(/^ال(?=..)/, '').replace(/[اوي]/g, '').replace(/(.)\1+/g, '$1');
  }
  w = w
    .replace(/kh/g, '5')
    .replace(/gh/g, '8')
    .replace(/ch|sh/g, 'c')
    .replace(/dj/g, 'j')
    .replace(/q/g, '9')
    .replace(/[aeiouyh'37]/g, '')
    .replace(/(.)\1+/g, '$1');
  return w;
}

export function tokens(s) {
  return normalize(s)
    .split(/[\s"«»()\[\]{}!?.:]+/)
    .filter(Boolean);
}
