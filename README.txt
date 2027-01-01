KIEKOUTSA V3 — MULTIJOUEUR EN TEMPS RÉEL

Ce projet est un vrai serveur web Node.js avec Socket.IO.
Les joueurs connectés au même site peuvent créer/rejoindre un salon et voir les mises à jour en direct.

LANCEMENT EN LOCAL
1. Installer Node.js 18 ou plus récent.
2. Ouvrir un terminal dans le dossier du projet.
3. Exécuter : npm install
4. Exécuter : npm start
5. Ouvrir http://localhost:3000

POUR JOUER SUR PLUSIEURS TÉLÉPHONES
Le serveur doit être déployé sur un hébergeur Node.js qui accepte les connexions WebSocket
(ex. Render ou Railway). Une fois déployé, partager l'URL publique avec les amis.
Le déploiement nécessite un compte d'hébergement et une action du propriétaire du compte ;
ce projet n'est pas publié sur Internet automatiquement.

FONCTIONNEMENT
- L'organisateur crée un salon et partage le code à 6 caractères.
- Les amis rejoignent le même code.
- L'organisateur sélectionne les fichiers audio et lance la partie.
- Le serveur diffuse le morceau courant et les scores en direct.
- Le premier joueur dont la réponse correspond au nom de fichier marque 1 point.
- Pour que les réponses soient reconnues, nommer les fichiers : Artiste - Titre.mp3
- Limite : 25 Mo par fichier, 30 fichiers maximum, 12 joueurs par salon.

À SAVOIR
- Les salons sont en mémoire : un redémarrage du serveur les ferme.
- Les fichiers audio sont stockés dans le dossier uploads. Sur certains hébergeurs,
  le disque peut être temporaire ; pour une production durable, ajouter un stockage objet.
- Utiliser uniquement des extraits que vous avez le droit de partager.
- Cette version est un prototype fonctionnel, pas encore une application commerciale durcie.
