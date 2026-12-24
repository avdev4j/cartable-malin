# Contributing to Cartable Malin

[English](#english) · [Français](#français)

## English

Thanks for your interest. Cartable Malin helps children with dyslexia, dysgraphia, attention difficulties or other specific needs, and beginning readers, with their homework. Ideas from parents, teachers, speech therapists and developers are all welcome.

### Ways to help

- **Report a bug**: open an issue with the "Bug" template. Say which device and browser you used (iPhone, Android, computer).
- **Suggest an idea**: open an issue with the "Idea" template. Describe the child's need first, then the solution you have in mind.
- **Send code**: for anything bigger than a small fix, open an issue first so we can agree on the approach before you spend time on it.
- **Security issue**: don't open a public issue. Follow [SECURITY.md](SECURITY.md).

### Principles to keep

These come from the project's vision. A pull request that goes against them will be declined, however well it is written.

- **Free to run.** No paid service and nothing that needs billing turned on (Cloudflare free plan only).
- **No scoring for children.** No stars, points, rankings or penalties on the child side.
- **One kind of exercise per mission.** Words and maths are never mixed in the same mission.
- **Neutral wording for adults.** The adult account can be a parent, a health professional or a teacher. The app says "guide" or "adult", never "parent".
- **Readable for dys children.** Keep reading comfort settings working (font, size, background, b/d/p/q colours, syllables) and test on a phone. Listening must work on iPhone.
- **Child privacy.** No tracking, no third-party fonts or scripts, no data sent outside the app.

### Setting up

```bash
npm install
npm run dev     # http://localhost:8787 (local D1 database)
npx playwright install chromium && npm test
```

No Cloudflare account is needed to run the app locally.

### Pull requests

1. Fork the repository and create a branch from `main`.
2. Keep each pull request focused on one change.
3. Add or update Playwright tests in `tests/` when behaviour changes. `npm test` must pass; GitHub Actions runs it on every pull request.
4. App texts are written in French in the code. Add the English version in `public/js/i18n-en.js`.
   A new game for Playtime is an app in `public/apps/`: see "Making an app for Playtime" in the README.
5. Update the documentation in the same pull request as the code: README, `docs/`, privacy page. In the README, change both the English and French parts.
6. Write commit messages in English.

Pull requests are merged with squash. The maintainer adds the line `Co-authored-by: Anthony <37835668+avdev4j@users.noreply.github.com>` to the squash commit, so you don't need to add it to your own commits.

### License

Cartable Malin is under the [GNU AGPL v3](LICENSE) (AGPL-3.0-only). By sending a contribution, you agree that it is published under the same license.

### Code of conduct

Everyone taking part agrees to follow the [code of conduct](CODE_OF_CONDUCT.md).

## Français

Merci de votre intérêt. Cartable Malin aide aux devoirs les enfants dyslexiques, dysgraphiques, avec des troubles de l'attention ou à besoins particuliers, et les lecteurs débutants. Les idées de parents, d'enseignants, d'orthophonistes et de développeurs sont toutes bienvenues.

### Comment aider

- **Signaler un bug** : ouvrez une issue avec le modèle « Bug ». Indiquez l'appareil et le navigateur utilisés (iPhone, Android, ordinateur).
- **Proposer une idée** : ouvrez une issue avec le modèle « Idée ». Décrivez d'abord le besoin de l'enfant, puis la solution que vous imaginez.
- **Envoyer du code** : pour tout ce qui dépasse une petite correction, ouvrez d'abord une issue pour qu'on se mette d'accord sur l'approche avant que vous y passiez du temps.
- **Problème de sécurité** : n'ouvrez pas d'issue publique. Suivez [SECURITY.md](SECURITY.md).

### Les principes à respecter

Ils viennent de la vision du projet. Une pull request qui va contre eux sera refusée, même si elle est bien écrite.

- **Gratuit à faire tourner.** Aucun service payant, rien qui demande d'activer la facturation (offre gratuite de Cloudflare uniquement).
- **Pas de notation côté enfant.** Pas d'étoiles, de points, de classements ni de malus.
- **Un seul type d'exercice par mission.** On ne mélange jamais mots et calcul dans une mission.
- **Un vocabulaire neutre pour les adultes.** Le compte adulte peut être un parent, un professionnel de santé ou un professeur. L'app dit « guide » ou « adulte », jamais « parent ».
- **Lisible pour les enfants dys.** Les réglages de confort de lecture doivent continuer à marcher (police, taille, fond, couleurs b/d/p/q, syllabes) ; testez sur téléphone. L'écoute doit marcher sur iPhone.
- **Vie privée des enfants.** Pas de pistage, pas de polices ni de scripts tiers, aucune donnée envoyée hors de l'app.

### Installation

```bash
npm install
npm run dev     # http://localhost:8787 (base D1 locale)
npx playwright install chromium && npm test
```

Pas besoin de compte Cloudflare pour faire tourner l'app en local.

### Pull requests

1. Forkez le dépôt et créez une branche à partir de `main`.
2. Une pull request = un seul changement.
3. Ajoutez ou mettez à jour les tests Playwright dans `tests/` quand le comportement change. `npm test` doit passer ; GitHub Actions le lance sur chaque pull request.
4. Les textes de l'app sont écrits en français dans le code. Ajoutez leur version anglaise dans `public/js/i18n-en.js`.
   Un nouveau jeu pour La Récré est une appli de `public/apps/` : voir « Créer une appli pour La Récré » dans le README.
5. Mettez à jour la documentation dans la même pull request que le code : README, `docs/`, page de confidentialité. Dans le README, modifiez les parties anglaise et française.
6. Écrivez les messages de commit en anglais.

Les pull requests sont fusionnées en squash. Le mainteneur ajoute la ligne `Co-authored-by: Anthony <37835668+avdev4j@users.noreply.github.com>` au commit de squash : vous n'avez pas à l'ajouter à vos propres commits.

### Licence

Cartable Malin est sous licence [GNU AGPL v3](LICENSE) (AGPL-3.0-only). En envoyant une contribution, vous acceptez qu'elle soit publiée sous la même licence.

### Code de conduite

Chaque participant s'engage à respecter le [code de conduite](CODE_OF_CONDUCT.md).
