# Sécurité de Scorpion V1 (revue du 7 déc. 2026)

## Ce qui protège les données
- **Aucune sortie réseau** : la politique de contenu de l'appli installable interdit toute connexion (`connect-src 'none'`),
  tout script venu d'ailleurs (`script-src 'self'`), les formulaires envoyés (`form-action 'none'`), les cadres et objets.
  Même un bug ou un texte piégé ne peut pas envoyer les données vers une banque ou un serveur.
- **Textes collés non fiables** : opérations, messages WhatsApp, texte partagé et sauvegardes sont toujours affichés
  comme du texte, jamais comme du code (échappement de chaque valeur). Vérifié par un test dans un vrai navigateur.
- **Sauvegardes importées et stockage relu** : chaque champ est vérifié (dates, heures, montants, catégories, identifiants),
  tronqué ou écarté. Taille plafonnée (5 Mo pour une sauvegarde, 200 000 caractères pour un collage).
- **Clés piégées** (`__proto__`, `constructor`) sans effet : tables sans prototype et vérifications `Object.hasOwn`.
- Tests : `tests/securite.test.js`.

## Observateur d'usage et signalements (V1.1)
- Rien n'est compté sans accord explicite ; l'accord se retire dans Réglages. Stockage à part (`scorpion.constat`), hors sauvegarde, effacé par « Tout effacer ».
- Seuls des noms d'action fixés par le code sont acceptés (`^[a-z][a-z0-9-]{0,39}$`) : un texte saisi ne peut pas devenir un nom d'action.
- Erreurs : type, message expurgé (guillemets, chiffres, lettres non latines retirés), fichier:ligne:colonne. Tailles bornées (80 actions, 20 erreurs, 30 jours).
- Appareil dans le rapport : système et navigateur en version majeure, taille d'écran ; jamais le modèle exact.
- Le rapport ne sort que par la feuille de partage, à l'initiative de l'utilisateur, après affichage complet. Dans l'APK, la page demande le partage
  par l'adresse `scorpion://partager` ; `MainActivity` ouvre le sélecteur Android (texte limité à 20 000 caractères, Scorpion exclu de la liste).
  Toujours aucune permission, aucune connexion. Tests : `tests/observateur.test.js`.

## Limites connues de la V1 (à traiter dans le paquet Android)
- Les données sont stockées **en clair** dans le stockage du navigateur du téléphone. Une autre appli ne peut pas les lire
  (Android isole chaque appli), mais quelqu'un qui a le téléphone déverrouillé en main peut les voir.
  → Paquet Android : base chiffrée (SQLCipher) avec clé dans l'Android Keystore, verrouillage par empreinte ou code.
- La **sauvegarde exportée** est un texte en clair : à garder dans un endroit sûr. → Plus tard : sauvegarde chiffrée par mot de passe.
- La **page d'essai** en ligne (artefact claude.ai) n'a pas la politique de contenu de l'appli installable (l'hébergeur impose la sienne,
  qui bloque déjà les connexions vers d'autres sites). Elle sert à essayer, pas à garder ses vraies données.
- Les SMS et notifications ne sont pas encore lus : quand ils le seront (V2), seule l'expéditeur Algérie Poste sera retenu
  et le texte ne sortira jamais du téléphone.

## Paquet Android (APK)
- Aucune permission demandée, pas même Internet : le système bloque toute connexion de l'appli.
- La vue web n'ouvre que les fichiers de l'appli ; toute autre adresse est refusée.
- Texte reçu par Partager : limité à 200 000 caractères et transmis à la page sous forme de chaîne échappée.
- `allowBackup=false` : les données ne partent pas dans la sauvegarde Google du téléphone.
- Clé de signature : dans `scorpion-v1-sauvegardes/cle-android/` (dossier privé du projet). Garder une copie hors ligne.
