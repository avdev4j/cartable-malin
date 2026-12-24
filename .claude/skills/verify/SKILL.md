---
name: verify
description: Vérifier un changement de Cartable Malin de bout en bout, avec les bons tests, les captures d'écran et ce qui reste à essayer sur un vrai iPhone. À utiliser après toute modification de public/, src/, tests/ ou bench/, avant de dire que c'est fini ou d'ouvrir une pull request.
---

# Vérifier un changement

## 1. Préparer

```bash
npm ci
npx playwright install chromium   # inutile si un Chromium est déjà installé
```

Playwright démarre lui-même deux Workers locaux (l'app et le banc de mesure), chacun avec une base D1 vide. Pas besoin de compte Cloudflare ni de `npm run dev`.

Si Playwright ne trouve pas son navigateur, `PW_CHROMIUM=/chemin/vers/chrome` lui en donne un autre. Pour lancer deux séries en même temps, donner à chacune son port : `PW_PORT=8790`.

## 2. Lancer les tests du changement

Un fichier : `npx playwright test --project=chromium tests/mission.spec.mjs`. Un seul test : ajouter `-g "une partie du titre"`.

| Ce qui change | Tests à lancer (`tests/….spec.mjs`) |
| --- | --- |
| Mise en page, `public/style.css`, écran nouveau ou modifié | `visuel`, `accessibilite`, `confort`, plus les tests de l'écran concerné |
| Texte affiché, traduction | `langue`, plus le test de l'écran concerné |
| Recomposer, lettres manquantes, bon mot parmi 3 | `mission`, `activites`, `apprendre`, `confort` |
| Écrire le mot | `ecrire` |
| Syllabes, sons en blocs | `syllabes`, `sons-en-blocs` |
| Phrases, homophones | `phrases` |
| Calculs et tables | `calculs`, `activites`, `corrections` |
| Texte à lire, photo | `lecture`, `voix-lecture` |
| Voix enregistrées | `voix-lecture`, `confort`, `place`, `securite`, `securite-acces` |
| Démarrage guidé, accueil et accès de l'enfant, fin de série | `parcours`, `mission`, `confort` |
| Parcours en étapes, mission du jour | `parcours-etapes`, `date-mission`, `apprendre` |
| Formulaire de mission, brouillons, plusieurs enfants | `mission`, `assistants`, `brouillons`, `plusieurs-enfants` |
| Mots de départ, onglet Mots | `catalogue`, `mots-anglais`, `parcours` |
| Stats, historique, révisions | `apprendre`, `corrections` |
| La Récré | `recre`, `recre-arcade`, `recre-puzzle` |
| Hors connexion, `public/sw.js`, fichier JS ajouté ou retiré | `hors-connexion`, `performance`, `corrections` |
| Connexion, codes, compte, route de l'API | `securite`, `securite-acces`, `passkey`, `admin` |
| Assistant IA (`src/mcp.js`, `src/oauth.js`) | `mcp`, `mcp-oauth` |
| Requête SQL, index, `src/schema.js`, `bench/` | `quotas`, `performance`, `hors-connexion` |

Pour un changement qui touche plusieurs lignes, lancer `npm test` en entier. Après un échec, ne relancer que les tests qui ont échoué. Ne jamais désactiver un test ni élargir une cible pour qu'il passe.

La CI relance tout dans Chromium et dans WebKit, le moteur de Safari, sur chaque pull request. En local, WebKit se lance avec `npx playwright install webkit`, puis `npm run test:safari`.

## 3. Regarder les captures

Pour tout changement visible, lancer `visuel` puis ouvrir les images de `captures/` qui montrent l'écran modifié, sur téléphone (360 px) et sur ordinateur (1366 px). Le test repère les blocs qui se chevauchent ou débordent. Il ne voit pas si l'écran est clair pour un enfant : c'est à vérifier à l'œil, avec `docs/DESIGN.md`.

Si l'écran modifié n'est pas dans `visuel.spec.mjs`, l'y ajouter. Regarder aussi l'écran avec la police OpenDyslexic, la taille A++ et le fond Contraste.

## 4. Dire ce qui reste à essayer

Les tests ne couvrent pas tout. Demander un essai sur un vrai iPhone quand le changement touche :

- le son : écoute d'un mot, voix enregistrée, voix de l'appareil, enregistrement au micro ;
- la 3D des jeux de la route ;
- l'installation sur l'écran d'accueil ;
- la prise de photo d'un texte.

## 5. Rendre compte

Dire quels tests ont tourné et leur résultat, quelles captures ont été regardées et ce qui reste à essayer à la main. Un test qui échoue ou qui n'a pas tourné se dit aussi.
