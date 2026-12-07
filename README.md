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

## APK Android
- `android/fabriquer-apk.sh` fabrique `dist/scorpion-<version>.apk` sans le SDK Android complet
  (outils pris sur Maven Central : android.jar API 16 pour compiler, dalvik-dx, apksig ; manifeste et ressources écrits par `android/outils/paquet.py`).
- Variables : `SCORPION_KEYSTORE` (fichier .p12), `SCORPION_KEYSTORE_MDP`, et facultatif `VCODE` / `VNAME`.
- L'appli Android ne demande **aucune permission** (pas même Internet) : Android lui interdit toute connexion.
- Android 7.0 et plus. Signature v2. Sauvegarde Android désactivée (`allowBackup=false`).
- `.github/workflows/apk.yml` refait l'APK sur GitHub (secrets `SCORPION_KEYSTORE_B64`, `SCORPION_KEYSTORE_MDP`).
- **La clé de signature** est indispensable pour publier chaque mise à jour : sans elle, les téléphones refusent la nouvelle version.
