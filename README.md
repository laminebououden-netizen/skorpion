# Scorpion V1

Liste de courses en darija / français / arabe, et suivi des dépenses Edahabia / BaridiMob par collage.
Tout reste sur le téléphone : l'appli n'a aucune connexion réseau (règle `connect-src 'none'`).

## Essayer
- Le plus simple : ouvrir `dist/scorpion.html` dans le navigateur du téléphone.
- Appli installable (hors ligne, bouton Partager d'Android) : servir `dist/web/` en HTTPS, l'ouvrir dans Chrome Android,
  menu ⋮ › « Ajouter à l'écran d'accueil ». Scorpion apparaît ensuite dans la liste du bouton Partager.

## Commandes
- `npm test` : tests des deux lecteurs de texte (Node 20+ ; aucune dépendance).
- `npm run build` : construit `dist/web/` et `dist/scorpion.html`.

## Fichiers
- `src/lib/normalize.js` : normalisation arabe / latin / arabizi, chiffres arabes.
- `src/lib/lexique.js` : produits courants et leurs variantes d'écriture (ajouter une ligne pour un produit).
- `src/lib/courses.js` : lecture d'une phrase de courses.
- `src/lib/operations.js` : lecture des opérations collées (historique BaridiMob, SMS de la Poste).
- `src/lib/categories.js` : catégories, règles intégrées, apprentissage des corrections.
- `src/lib/store.js` : stockage local, sauvegarde par texte.
- `src/app.js` : écrans Lqadya, Masrouf, Réglages.

Voir `SECURITE.md` pour la revue de sécurité et `ARCHITECTURE.md` pour la suite (paquet Android, SMS, notifications, synchronisation).
