# Cartable Malin 🎒

Application ludique d'aide aux devoirs pour les enfants dys (dyslexie, dysgraphie).

## Fonctionnement

**Espace parent** (compte e-mail + mot de passe)
- **Enfants** : prénom + avatar (modifiables), réglages de confort de lecture (police Andika / OpenDyslexic / Lexend, taille des lettres, fond crème / pastel / blanc / fort contraste, lettres qui se ressemblent en couleur, syllabes colorées, mot modèle montré avant, petits sons), et **📊 Stats** : nombre de sessions, réussite moyenne, mots les plus difficiles, ressenti de l'enfant, bouton « Remettre les stats à zéro », et **historique des sessions** en lecture seule (pour chaque mot : première réponse avec les erreurs soulignées, nombre d'essais, ampoules utilisées).
- **🔑 Accès enfant** : un code tiré au hasard ou choisi par le parent (6 lettres ou chiffres minimum, unique), ou un lien direct, permet à l'enfant d'ouvrir ses sessions sans le compte parent. L'appareil reste connecté ; « Nouveau code » ou « Retirer l'accès » déconnecte les appareils.
- **Mots** : la banque de mots, réutilisables dans plusieurs groupes. Toucher une lettre la marque **muette** (grisée pour l'enfant). 🎙 enregistre la voix du parent pour un mot, c'est elle que l'enfant entend.
- **✨ Idées de mots** (onglets Mots, Groupes et dans un groupe) : plus de 500 mots intégrés, gratuits et hors ligne, rangés par son (ou, on, an, oi, ch, gn…), mots outils et thèmes, du CP au CM. Lettres muettes déjà marquées. On ajoute un mot, toute la liste, 10 mots au hasard, ou on crée un groupe tout prêt. L'ajout à la main reste possible.
- **Unicité des mots** : un mot n'existe qu'une fois (sans tenir compte des majuscules ni des espaces ; « où » et « ou » restent deux mots). Les doublons créés avant sont signalés « ⚠️ doublon ».
- **Groupes de mots** : on y ajoute un mot existant (suggestions) ou on en crée un nouveau. ✕ retire un mot du groupe sans le supprimer. Supprimer un groupe le retire aussi des sessions.
- **Sessions** (modifiables) : pour un enfant, un ou plusieurs groupes de mots (dans l'ordre choisi), un niveau, les mots à revoir et un mode.
  Niveaux : *Avec aide* (lettres du mot + ampoule 💡 qui place la lettre suivante), *Normal* (lettres du mot), *Avancé* (lettres en plus, surtout des lettres qu'on confond).
  Mots à revoir : les mots ratés lors de la dernière tentative reviennent dans un groupe « Mots à revoir » en fin de session.
  Modes :
  1. *Correction immédiate* : les lettres fausses s'affichent en rouge, les bonnes restent en place ; l'enfant corrige avant de passer au mot suivant.
  2. *Continu* : l'enfant enchaîne les mots ; le résultat s'affiche à la fin du groupe.

**Jeu de l'enfant** (▶ Jouer sur une session, ou « Je suis un enfant » + code)
- **⏭ Passer ce mot** si l'enfant n'y arrive pas : le mot est montré (correction immédiate), compté comme à revoir et marqué « passé » dans l'historique.
- Le bouton **Aa** change pendant la séance la police, la taille des lettres, le fond et les aides (b d p q en couleur, syllabes en couleur, voir le mot avant, petits sons) ; les choix sont gardés pour les séances suivantes.
- 🔊 écoute le mot. Aucune note ni étoile : des encouragements animés. Lettres en tuiles à glisser au doigt ou à la souris (ou toucher pour poser dans la première case libre). Première lettre en majuscule, lettres muettes grisées, gros bouton Valider.
- À la fin de chaque groupe : résumé, puis **Groupe suivant**, **Corriger les mots ratés** ou **Réessayer tout le groupe**.
- À la fin de la session : auto-évaluation en 5 niveaux (très difficile → très facile).

Voix utilisée : l'enregistrement du parent, sinon une voix serveur si `GOOGLE_TTS_API_KEY` est configuré, sinon la synthèse vocale du navigateur.

## Technique

- `public/` : interface (HTML, CSS, modules JS sans dépendance).
- `src/index.js` : Worker Cloudflare, API JSON `/api/*`, base **D1** (binding `DB`), schéma créé automatiquement. Mots de passe hachés (PBKDF2), session par cookie HttpOnly.
- La base D1 est créée automatiquement au premier déploiement (provisionnement automatique de Wrangler).

```bash
npm install
npm run dev     # http://localhost:8787 (base D1 locale)
npm run deploy
```

Déploiement automatique : chaque push sur `main` est déployé par Cloudflare (Workers Builds).
