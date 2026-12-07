# Architecture de Scorpion V1 et suite

## Pile choisie : appli web installable (PWA) en JavaScript, emballée plus tard en paquet Android
Pourquoi plutôt que React Native tout de suite :
- Elle se teste aujourd'hui sur n'importe quel téléphone, sans Play Store ni compilation Android.
- Le bouton Partager d'Android marche déjà (Web Share Target), sans permission.
- Le cœur (lecture des phrases et des opérations, catégories) est du JavaScript pur, testé, sans dépendance :
  il se reprend tel quel dans un paquet Android (Capacitor) ou dans React Native.
- Pour lire les SMS (V2), on emballe ces mêmes fichiers avec Capacitor et on ajoute un petit module Kotlin.
  Rien n'est à réécrire.

## Couches
1. Lecteurs de texte (`src/lib/`) : fonctions pures, sans écran ni stockage. Ce sont elles que les tests vérifient.
2. Stockage (`store.js`) : interface `charger / sauver`. V1 : localStorage. Ensuite : base chiffrée sur le téléphone.
3. Écrans (`app.js`).

## Sources d'opérations
Toutes passent par `lireOperations(texte)` puis `categoriser(op, memoire)` :
- V1 : collage de l'historique BaridiMob ou d'un SMS ; texte partagé vers Scorpion.
- Ensuite : lecture des SMS reçus (module Kotlin, permission READ_SMS, examen Google Play) ;
  notifications de l'appli BaridiMob (NotificationListenerService) ; capture d'écran partagée avec lecture du texte sur le téléphone.
  Chaque source ne fait que fournir du texte au même lecteur.

## Sens unique banque → client
Aucune donnée ne quitte le téléphone. Il n'existe aucune fonction d'envoi. La future activation par code banque
ne transmettra que l'activation, jamais les données.

## Hors V1, prévu par la structure
- Synchronisation chiffrée de bout en bout : l'état est un seul objet versionné (`VERSION_DONNEES`, `migrer`).
- Famille, abonnement, rappels, enveloppes : nouveaux champs de l'état et nouveaux onglets.
- Produits appris de l'utilisateur : `setProduitsPerso` existe, l'écran pour les ajouter reste à faire.

## Construire le paquet Android (quand un dépôt est lié)
`npm i @capacitor/core @capacitor/cli @capacitor/android && npx cap init Scorpion dz.scorpion --web-dir dist/web && npx cap add android && npx cap sync`
puis `./gradlew assembleDebug` dans `android/` (Android SDK nécessaire : il n'est pas disponible dans l'environnement de Claude,
mais une action GitHub peut le faire).
