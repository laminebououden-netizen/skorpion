# Scorpion V1

Liste de courses en darija / français / arabe, et suivi des dépenses Edahabia / BaridiMob par collage.
Tout reste sur le téléphone : l'appli n'a aucune connexion réseau (règle `connect-src 'none'`).

## Essayer
- Le plus simple : ouvrir `dist/scorpion.html` dans le navigateur du téléphone.
- Appli installable (hors ligne, bouton Partager d'Android) : servir `dist/web/` en HTTPS, l'ouvrir dans Chrome Android,
  menu ⋮ › « Ajouter à l'écran d'accueil ». Scorpion apparaît ensuite dans la liste du bouton Partager.

## Commandes
- `npm test` : tests des lecteurs de texte, de la sécurité et de l’observateur (Node 20+ ; aucune dépendance).
- `npm run build` : construit `dist/web/` et `dist/scorpion.html`.

## Fichiers
- `src/lib/normalize.js` : normalisation arabe / latin / arabizi, chiffres arabes.
- `src/lib/lexique.js` : produits courants et leurs variantes d'écriture (ajouter une ligne pour un produit).
- `src/lib/courses.js` : lecture d'une phrase de courses.
- `src/lib/operations.js` : lecture des opérations collées (historique BaridiMob, SMS de la Poste).
- `src/lib/categories.js` : catégories, règles intégrées, apprentissage des corrections.
- `src/lib/store.js` : stockage local, sauvegarde par texte.
- `src/lib/xlsx.js` : écriture et lecture de classeurs Excel (.xlsx) sans dépendance (zip, décompression, XML).
- `src/lib/classeur.js` : sauvegarde Scorpion en .xlsx (feuilles Courses, Opérations, Règles, Appris, Historique) et relecture vérifiée.
- `src/lib/observateur.js` : observateur d'usage (clics, temps par écran, latence, erreurs) et rapport de signalement.
- `src/lib/affichage.js` : taille du texte (Normale 18 px par défaut, Grande 20 px, Très grande 23 px), gardée sur le téléphone, hors sauvegarde.
- `src/app.js` : écrans Lqadya, Masrouf, Réglages, Signaler.

## Sauvegarde Excel (V1.2.4)
- Réglages → **Fichier Excel** : « Enregistrer en Excel » crée `scorpion-AAAA-MM-JJ.xlsx` (une feuille par sorte de données, titres en français) ;
  « Ouvrir un fichier Excel » le relit et demande confirmation avant de remplacer les données.
- Le fichier peut être modifié dans Excel, Google Sheets ou WPS (ne pas renommer les feuilles ni les titres de colonnes).
- APK : le sélecteur de fichiers d'Android (Storage Access Framework) laisse choisir l'endroit (Téléchargements, Drive…), **sans permission**.
  Navigateur : téléchargement classique et choix de fichier.

## Observateur d'usage et signalements (V1.1)
- **Constat d'usage** (Réglages) : visites, temps par écran, nombre d'actions par bouton, temps de réaction (moyenne, max, médiane),
  actions lentes (≥ 500 ms), clics répétés (3 en 1 s sur le même bouton), lectures sans résultat, erreurs JavaScript.
  Demandé à la première ouverture (« Oui, compter » / « Non merci »), désactivable à tout moment, remis à zéro par « Tout effacer ».
- Ne compte **que des chiffres et des noms de boutons écrits dans le code**, jamais un article, un montant, un libellé, un SMS
  ou un texte partagé. Les messages d'erreur sont expurgés (passages entre guillemets, chiffres et lettres arabes retirés).
- **Signaler** (bouton en haut) : type (dysfonctionnement ou proposition), écran concerné, description, constat joint si l'utilisateur le veut.
  Le rapport s'affiche en entier, puis part par la feuille de partage du téléphone vers l'appli que l'utilisateur choisit (WhatsApp, e-mail…),
  ou se copie. Scorpion n'envoie rien lui-même.

Voir `SECURITE.md` pour la revue de sécurité et `ARCHITECTURE.md` pour la suite (paquet Android, SMS, notifications, synchronisation).

## APK Android
- `android/fabriquer-apk.sh` fabrique `dist/scorpion-<version>.apk` sans le SDK Android complet
  (outils pris sur Maven Central : android.jar API 16 pour compiler, dalvik-dx, apksig ; manifeste et ressources écrits par `android/outils/paquet.py`).
- Variables : `SCORPION_KEYSTORE` (fichier .p12), `SCORPION_KEYSTORE_MDP`, et facultatif `VCODE` / `VNAME`.
- L'appli Android ne demande **aucune permission** (pas même Internet) : Android lui interdit toute connexion.
- Android 7.0 et plus. Signature v2. Sauvegarde Android désactivée (`allowBackup=false`).
- `.github/workflows/apk.yml` refait l'APK sur GitHub (secrets `SCORPION_KEYSTORE_B64`, `SCORPION_KEYSTORE_MDP`).
- **La clé de signature** est indispensable pour publier chaque mise à jour : sans elle, les téléphones refusent la nouvelle version.
