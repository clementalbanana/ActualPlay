# 🎲 ActualPlay Dashboard

**ActualPlay Dashboard** est une application web complète conçue pour faciliter la gestion et l'affichage d'une partie de Jeu de Rôle sur table (JdR/TTRPG) diffusée en direct (Twitch, YouTube).

Elle permet de connecter en temps réel les interfaces des **Joueurs**, du **Maître du Jeu (MJ)** et un **Overlay** pour OBS/XSplit via WebSockets.

## ✨ Fonctionnalités

### 🛡️ Interface Joueur
*   **Fiche de Personnage :** Gestion des PV (Barre de vie) et de l'Or. L'armure et les autres compteurs facultatifs se gèrent via les statistiques personnalisées.
*   **Statistiques Personnalisées :** Ajout dynamique de compteurs (Mana, Points de Ki, Munitions, etc.) via un formulaire intuitif.
*   **Caractéristiques :** Force, Dextérité, Intelligence, Sagesse et Charisme (plus celles ajoutées par le joueur), de 0 à 100. Le bouton « Lancer » tire 1d100 : le jet est réussi si le dé est inférieur ou égal à la caractéristique. Le verdict s'affiche dans l'historique, l'overlay ne montre que le dé et le total.
*   **Panier de Dés :** Système de "Dice Tray" permettant de préparer une poignée de dés (ex: 2d6 + 1d8) et de tout lancer en une fois.
*   **Macros de Dés :** Le contenu du panier peut être enregistré comme macro (ex: « Attaque Épée » = 1d20 + 1d8 + 4) puis relancé en un clic. Les macros sont sauvegardées avec la fiche.
*   **Sauvegarde de Session :** Le personnage est lié à la session du navigateur.

### 👑 Interface Maître du Jeu (MJ)
*   **Gestion des Boss :** Création de plusieurs boss (nom, PV, barres de stats perso), affichables ou masquables individuellement sur l'overlay.
*   **Macros de Dés :** Préréglages de jets du MJ, sauvegardés dans `data/gm-macros.json`.
*   **Lancer de Dés MJ :** Panier de dés identique aux joueurs pour les jets du MJ.
*   **Projection d'Images :** Upload et affichage d'images (PNJ, Lieux, Indices) directement sur l'overlay.
*   **Journal des Logs :** Historique de tous les lancers de dés effectués par les joueurs et le MJ.

### 📺 Overlay (Stream)
*   **Design Transparent :** Fond transparent prêt à être intégré comme "Source Navigateur" dans OBS.
*   **Mise à jour Temps Réel :** Les barres de vie et stats bougent instantanément.
*   **Notifications de Dés :** Affichage visuel des résultats de dés (Total + Détails) au centre de l'écran, avec le nom de la macro utilisée.
*   **Effets Critiques :** Sur un critique (un d100 qui fait 5 ou moins), explosion de particules, flash et secousse de l'écran.
*   **Affichage Dynamique :** Les fiches des joueurs s'ajoutent et se retirent automatiquement selon la connexion.

## 🚀 Installation

1.  **Prérequis :** Assurez-vous d'avoir [Node.js](https://nodejs.org/) installé sur votre machine.
2.  **Cloner le projet :**
    ```bash
    git clone https://github.com/clementalbanana/ActualPlay.git
    cd ActualPlay
    ```
3.  **Installer les dépendances :**
    ```bash
    npm install
    ```
4.  **Lancer le serveur :**
    ```bash
    node server.js
    ```

## 🎮 Utilisation

Une fois le serveur lancé (par défaut sur le port 3000), ouvrez votre navigateur :

*   **Portail d'accueil :** `http://localhost:3000/` (Public : règles + fiches de personnages publiques en lecture seule)
*   **Interface Joueur :** `http://localhost:3000/create` (À ouvrir sur les téléphones/PC des joueurs — ancienne URL `/`)
*   **Interface MJ :** `http://localhost:3000/gm.html` (À ouvrir sur l'écran du MJ)
*   **Règles :** `http://localhost:3000/regles`
*   **Overlay :** `http://localhost:3000/overlay.html` (À ne pas ouvrir directement, voir section OBS)

### 🔒 Accès protégé (joueurs / MJ)

Les pages `/create` et `/gm.html` sont réservées aux participants : un premier accès
redirige vers `/login` qui demande un mot de passe partagé. Le portail, les règles,
les fiches publiques et l'overlay restent librement accessibles.

Le mot de passe se configure via la variable d'environnement `APP_PASSWORD`
(valeur par défaut si non défini : `ElieEnBikini!2026`).

```bash
APP_PASSWORD="MonMotDePasse" node server.js
```

### 💾 Sauvegarde des données

Les fiches, les macros, les boss, l'image projetée et les images uploadées sont
enregistrés sur le disque du serveur (`data/` et `public/images/`).

Chez un hébergeur en ligne, ce disque est souvent effacé à chaque redémarrage ou
déploiement. Il faut alors ajouter un **disque persistant** (volume) et indiquer
son chemin dans la variable `DATA_DIR` : tout y sera enregistré, images comprises.

```bash
DATA_DIR=/var/data node server.js
```

### 📄 Import depuis Google Docs

Sur la fiche de personnage, coller le lien de partage (ou l'ID) d'un Google Doc
**public** (« Tous les utilisateurs disposant du lien peuvent consulter »), puis
cliquer sur « Importer depuis Google Docs ». Le serveur lit l'export texte du
document et remplit les statistiques trouvées sous la forme `Nom: valeur` :

*   `PV` (ou `Points de Vie`) → PV courants **et** PV max
*   `Or`
*   toute statistique personnalisée déjà présente sur la fiche (par son nom)
*   `Description :` → le paragraphe qui suit (affiché sur la fiche publique en lecture seule, `/fiche?id=…`)

## 🎥 Intégration OBS / Streamlabs

1.  Dans OBS, ajoutez une nouvelle source : **Navigateur (Browser Source)**.
2.  Nommez-la "Overlay JdR".
3.  Dans le champ URL, mettez : `http://localhost:3000/overlay.html`
4.  Définissez la taille (Largeur x Hauteur) correspondant à votre canvas (ex: `1920` x `1080`).
5.  Cochez la case "Rafraîchir le cache de la page actuelle".
6.  Validez. L'overlay est maintenant superposé à votre caméra/jeu !

## 🛠️ Technologies Utilisées

*   **Backend :** Node.js, Express
*   **Temps Réel :** Socket.io
*   **Frontend :** HTML5, JavaScript (Vanilla)
*   **Styles :** Tailwind CSS (via CDN), CSS3 (Animations)
*   **Uploads :** Multer

## 📄 Licence

Ce projet est sous licence MIT. Vous êtes libre de le modifier et de l'utiliser pour vos propres streams.
