// Construit deux versions :
//  dist/web/            appli installable (PWA) : hors ligne, bouton Partager d'Android ; base du futur paquet Android
//  dist/scorpion.html   un seul fichier, pour essayer Scorpion en l'ouvrant dans un navigateur
import { readFileSync, writeFileSync, mkdirSync, cpSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(racine, 'src');
const dist = join(racine, 'dist');
rmSync(join(dist, 'web'), { recursive: true, force: true }); // les APK déjà fabriqués restent dans dist/
mkdirSync(dist, { recursive: true });
cpSync(src, join(dist, 'web'), { recursive: true });

const ordre = ['lib/normalize.js', 'lib/lexique.js', 'lib/operations.js', 'lib/courses.js', 'lib/categories.js', 'lib/store.js', 'lib/xlsx.js', 'lib/classeur.js', 'lib/observateur.js', 'lib/affichage.js', 'app.js'];
const js = ordre
  .map((f) => `// ---- ${f}\n` + readFileSync(join(src, f), 'utf8')
    .replace(/^import .* from '.*';\n/gm, '')
    .replace(/^export (const|function|let)/gm, '$1'))
  .join('\n');
const css = readFileSync(join(src, 'styles.css'), 'utf8');
const icone = 'data:image/svg+xml,' + encodeURIComponent(readFileSync(join(src, 'icon.svg'), 'utf8'));
const html = readFileSync(join(src, 'index.html'), 'utf8')
  .replace(/<meta http-equiv="Content-Security-Policy"[^>]*>\n/, '')
  .replace('<link rel="manifest" href="manifest.webmanifest">\n', '')
  .replace('href="icon.svg"', `href="${icone}"`)
  .replace('<link rel="stylesheet" href="styles.css">', `<style>\n${css}</style>`)
  .replace('<script type="module" src="app.js"></script>', `<script type="module">\nwindow.SCORPION_FICHIER_UNIQUE = true;\n${js}\n</script>`);
writeFileSync(join(dist, 'scorpion.html'), html);
console.log('dist/web et dist/scorpion.html prêts');
