# Cartable Malin 🎒

**Français** · [English](README.en.md)

Application ludique d'aide aux devoirs pour les enfants dys (dyslexie, dysgraphie).

## Langues

L'app fonctionne en français et en anglais.
- Chaque adulte choisit la langue de l'app sur son appareil, dans Mon compte ou sur l'écran de connexion. Sans choix, l'app suit la langue du navigateur.
- Chaque enfant a sa propre langue, à choisir dans sa fiche.
- Chaque mot a sa langue (français ou anglais), et une mission n'utilise que des mots d'une seule langue, Mission du jour comprise. La voix, les lettres en plus et les mots proposés suivent la langue du mot.
- Environ 240 mots anglais de départ (Reception à Year 2) sont fournis avec chaque compte, en plus des mots français, avec « a » / « an » affichés tout faits. Les mots anglais sont aussi découpés en syllabes.

## Fonctionnement

**QG du guide** (compte e-mail + mot de passe). Le guide est l'adulte qui prépare les missions : parent, orthophoniste, enseignant…
- **Pour bien démarrer** : tant que le guide n'a pas lancé son premier enfant, l'onglet Missions affiche 3 étapes : ajouter un enfant (le prénom suffit ; l'avatar et les réglages se changent ensuite), préparer une mission (choisir ses mots, ou « Essayer avec 6 mots » de CP en un clic), puis la jouer ici ou créer l'accès de l'enfant. Après chaque nouvelle mission, un encadré propose de la jouer tout de suite ou de créer l'accès de l'enfant. Le formulaire de mission replie niveau, mode et options sous « Réglages de la mission », avec un résumé ; le choix de l'enfant n'apparaît que s'il y en a plusieurs.
- **Compte** (⚙️ à côté de l'e-mail) : un **code de secours** est donné à l'inscription ; il permet de choisir un nouveau mot de passe (« Mot de passe oublié ? ») et ne sert qu'une fois. On peut aussi changer son mot de passe, **télécharger ses données** (JSON) et **supprimer son compte**. Page [confidentialité](public/confidentialite.html).
- **Enfants** : prénom + avatar (modifiables), réglages rangés en quatre parties : aide à la lecture (police Andika / OpenDyslexic / Lexend, taille des lettres, lettres espacées, lettres qui se ressemblent en couleur, syllabes colorées, minuscules), écran (fond crème / pastel / blanc / fort contraste, mode calme), sons et voix (consignes lues à voix haute, bruitages), rythme (séries courtes, l'enfant passe lui-même au mot suivant), et **📊 Stats** : nombre de missions, réussite moyenne, **révisions** (boîtes 1 à 5 et bouton « Jouer la mission du jour »), **semaine par semaine** (mots joués et part réussie), **types d'erreurs** (ordre des lettres, lettres miroir b/d/p/q, sons proches f/v t/d…, autres, avec exemples), **réussite par famille de mots**, mots les plus difficiles, ressenti de l'enfant, bouton « Remettre les stats à zéro », et **historique des missions** en lecture seule (pour chaque mot : première réponse avec les erreurs soulignées, nombre d'essais, ampoules utilisées).
- **🔑 Accès enfant** : un code tiré au hasard ou choisi par le guide (6 lettres ou chiffres minimum, unique), ou un lien direct, permet à l'enfant d'ouvrir ses missions sans le compte du guide. Un QR code du lien s'affiche aussi : la tablette le scanne avec son appareil photo. L'appareil reste connecté ; « Nouveau code » ou « Retirer l'accès » déconnecte les appareils.
- **Mots** : plus de 400 mots intégrés dès la création du compte (noms avec leur article : « la girafe »), avec leurs lettres muettes, rangés en familles de mots : niveau (CP, CE1, CE2, CM), son (son oi, son ch…), thème (animaux, école…) et mots outils. On peut créer ses mots, créer ses propres familles (ex. « dictée 12 »), filtrer par famille, et ranger d'un coup tous les mots affichés dans une famille. Toucher une lettre la marque **muette** (grisée pour l'enfant). 🎙 enregistre la voix du guide, c'est elle que l'enfant entend ; « 🎙 Enregistrer ma voix » enchaîne les mots affichés qui n'en ont pas, un par un. Le formulaire de mission signale les mots sans voix enregistrée. Un mot n'existe qu'une fois (majuscules et espaces ignorés ; « où » et « ou » restent deux mots).
- **🏷 Familles de mots** (dans l'onglet « Mots et familles », partie « Mes familles de mots » repliée en haut) : la liste des familles ; ouvrir une famille permet de la renommer, de la supprimer (les mots restent), d'y ajouter ou retirer des mots (recherche, création directe), et de **créer une mission avec ses mots**.
- **🌟 Mission du jour** (boîtes de Leitner) : chaque mot joué va dans une boîte. Réussi du premier coup sans aide, il monte d'une boîte et revient plus tard (1, 2, 4, 8, 16 jours) ; réussi avec de l'aide (ou dans une mission « Le bon mot parmi 3 » ou « Assembler les syllabes »), il reste dans sa boîte ; raté ou passé, il retourne en boîte 1. Les mots à revoir (10 au plus, les plus fragiles d'abord) forment une « Mission du jour » en tête de la liste de l'enfant, chaque jour où il y en a. Dans la fiche de l'enfant, « ⏩ Passer au lendemain » avance ses révisions d'un jour pour tester.
- **🛡 Superadmin** : le compte dont l'e-mail est dans le secret Cloudflare `SUPERADMIN_EMAIL` voit l'onglet Admin : vue d'ensemble (guides venus dans l'app sur 7 et 30 jours, enfants actifs, missions par type, mots joués et part réussie sur 8 semaines, ressenti), création d'un compte de guide avec un mot de passe provisoire (le guide en choisit un autre à sa première connexion, et reçoit alors son code de secours), liste des guides, fiche d'un guide (ses enfants et ses stats), désactivation et réactivation (rien n'est effacé ; le guide et ses enfants ne peuvent plus se connecter), nouveau code de secours pour un guide bloqué, suppression. Personne ne peut devenir superadmin depuis l'app.
- **🆕 Nouveautés** (lien en haut du QG) : la liste des changements, la plus récente en haut. Un point signale une nouveauté pas encore vue sur l'appareil. À compléter dans `public/js/changelog.js` à chaque mise en ligne.
- **Missions** (modifiables, ⧉ pour dupliquer) : pour un enfant, des mots choisis avec une recherche (auto-complétion, création directe si le mot n'existe pas) et des filtres par famille de mots (« Ajouter les N mots trouvés »), un niveau, l'option « recomposer aussi l'article » et un mode. Une longue mission est découpée en séries d'environ 10 mots, avec un résumé après chaque série.
  Niveaux : *Avec aide* (lettres du mot + ampoule 💡 qui place la lettre suivante), *Normal* (lettres du mot), *Avancé* (lettres en plus, surtout des lettres qu'on confond).
  Modes :
  1. *Correction immédiate* : les lettres fausses s'affichent en rouge, les bonnes restent en place ; l'enfant corrige avant de passer au mot suivant.
  2. *Continu* : l'enfant enchaîne les mots ; le résultat s'affiche à la fin de la série.

- **Activités** (une par mission, jamais mélangées) : 🔤 *Recomposer le mot*, 🧩 *Lettres manquantes* (une partie des lettres est déjà posée, en priorité on fait trouver les lettres muettes), 👀 *Le bon mot parmi 3* (on écoute, on choisit l'orthographe juste parmi des erreurs plausibles : son proche, lettre miroir, lettres inversées, lettre muette oubliée), 🧱 *Assembler les syllabes* (plusieurs mots par écran, chacun avec son 🔊 ; leurs syllabes sont mélangées et l'enfant reforme chaque mot ; le guide choisit 2 à 5 mots au plus par écran, 3 par défaut, et les mots sont répartis au plus juste : 5 mots avec 3 au plus donnent 3 puis 2 ; avec aide, l'ampoule place la syllabe suivante ; en avancé, des syllabes en trop tirées d'erreurs plausibles), ✖️ *Tables de multiplication* (tables choisies, 10, 20 ou 30 calculs, 3 réponses proposées).
- **📚 Parcours en étapes** (une activité de mots) : la même liste de mots travaillée en 2 à 4 étapes, chacune avec son activité et son niveau (par défaut : 👀 le bon mot parmi 3, 🧩 lettres manquantes avec aide, 🔤 recomposer en normal). L'enfant enchaîne les étapes dans la même séance ; entre deux étapes, il continue ou fait une pause, et reprend plus tard à l'étape suivante. Ressenti à la fin du parcours. Le bouton 📚 d'une mission crée un parcours avec ses mots. Seule la dernière étape fait changer les boîtes de révision. La Mission du jour devient un parcours quand des mots sont en boîte 1 ou 2 (bon mot parmi 3 et lettres manquantes pour eux, puis tous les mots à recomposer, 8 mots au plus).
- **📒 Autocollants** : un par jour où l'enfant joue. On récompense la régularité, sans note ni série perdue. L'album est sur l'écran de l'enfant et dans sa fiche.

**Jeu de l'enfant** (▶ Jouer sur une mission, ou « Je suis un enfant » + code)
- Au tout premier mot à tuiles, une main animée montre le geste (toucher ou glisser une lettre dans une case), une fois par enfant et par appareil ; jamais en mode calme, et sans mouvement si l'appareil demande moins d'animations.
- Sur l'écran de l'enfant, la première mission à faire est mise en avant (« 👉 Commence par celle-ci »). Avant de commencer, 2 ou 3 images montrent ce qu'il va faire (ex. 🔊 J'écoute le mot, 🔤 Je range les lettres, ✔ Je valide).
- **⏭ Passer ce mot** si l'enfant n'y arrive pas : le mot est montré (correction immédiate), compté comme à revoir et marqué « passé » dans l'historique.
- Le bouton **Aa** change pendant la séance la police, la taille des lettres, le fond et les aides (b d p q en couleur, syllabes en couleur, voir le mot avant, bruitages), rangés comme dans le QG ; les choix sont gardés pour les séances suivantes.
- 🔊 écoute le mot. Aucune note ni étoile : des encouragements animés. Lettres en tuiles à glisser au doigt ou à la souris (ou toucher pour poser dans la première case libre). Première lettre en majuscule, lettres muettes grisées, gros bouton Valider.
- L'article est affiché tout fait (« La » + cases pour « girafe ») : l'enfant recompose le nom (sauf si la mission demande de recomposer l'article).
- Au clavier (ordinateur) : taper une lettre la pose dans la première case libre, Retour arrière l'enlève, Entrée valide.
- Les lettres fausses sont marquées ✗ (bord en pointillés) et les bonnes ✓, pas seulement par la couleur.
- À la fin de chaque série : résumé, puis **Série suivante**, **Corriger les mots ratés** ou **Tout réessayer**. À la fin de la mission, **Terminer** mène au ressenti. Les mots ratés reviennent dans la Mission du jour.
- À la fin de la mission : auto-évaluation en 5 niveaux (très difficile → très facile).

Voix utilisée : l'enregistrement du guide, sinon une voix serveur si `GOOGLE_TTS_API_KEY` est configuré, sinon la synthèse vocale du navigateur.

## Technique

- `public/` : interface (HTML, CSS, modules JS sans dépendance).
- `src/index.js` : Worker Cloudflare, API JSON `/api/*`, base **D1** (binding `DB`), schéma créé automatiquement. Mots de passe hachés (PBKDF2), mission par cookie HttpOnly.
- La base D1 est créée automatiquement au premier déploiement (provisionnement automatique de Wrangler).
- Passkeys (WebAuthn, `@simplewebauthn/server`) : le guide en ajoute dans Mon compte, puis se connecte avec « 🔑 Se connecter avec une passkey », sans e-mail ni mot de passe.
- Sécurité : essais de connexion limités (guide, code enfant, code de secours ; 429 au-delà), en-têtes de sécurité (`public/_headers` pour l'app, CSP stricte), l'API n'accepte que du JSON.
- Application installable (PWA) : `manifest.webmanifest`, `sw.js` (réseau d'abord, copie locale hors ligne), icônes dans `public/icons/`.
- Schéma versionné (table `meta`, `schema_version`) : les migrations ne tournent qu'une fois. Journaux structurés (Workers Logs, gratuits) pour les erreurs et migrations.
- Les enregistrements de voix restent dans D1 : R2 demanderait d'activer la facturation Cloudflare.
- Quotas gratuits Cloudflare (D1 : 5 millions de lignes lues et 100 000 écrites par jour) : chaque requête passe par un index, sans parcourir les données des autres guides. `bench/` mesure les lignes lues et écrites par appel (`npx wrangler dev -c bench/wrangler.jsonc --port 8799 --persist-to bench/state`, puis `node bench/run.mjs 20`).
- Tests de bout en bout Playwright dans `tests/` (`npm test`), lancés par GitHub Actions à chaque push.
- Contrôle visuel (`tests/visuel.spec.mjs`) : les pages principales sont ouvertes sur téléphone (360 px) et sur ordinateur (1366 px). Le test échoue si deux blocs se chevauchent ou se collent, si un bouton ou un texte déborde, si la page est plus large que l'écran, ou si « null » s'affiche. Les captures de chaque page sont dans l'artefact `captures-ecran` de chaque passage GitHub Actions.

```bash
npm install
npm run dev     # http://localhost:8787 (base D1 locale)
npx playwright install chromium && npm test   # tests (Worker local sur le port 8788, base vide)
npm run deploy
```

Déploiement automatique : chaque push sur `main` est déployé par Cloudflare (Workers Builds).

## Contribuer

Chaque commit porte la ligne `Co-authored-by: Anthony <37835668+avdev4j@users.noreply.github.com>`, squash de PR compris. Voir [CLAUDE.md](CLAUDE.md). Pour l'ajouter automatiquement : `git config core.hooksPath .githooks`.

Si vous modifiez le README, mettez à jour les deux langues : ce fichier et [README.en.md](README.en.md) (anglais).

## Licence

Cartable Malin est un logiciel libre sous licence [GNU AGPL v3](LICENSE) (AGPL-3.0-only). Vous pouvez l'utiliser, le modifier et le partager. Si vous mettez en ligne une version modifiée, vous devez publier son code sous la même licence.
