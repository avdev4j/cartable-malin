# Consignes pour travailler sur ce dépôt

## Où sont les informations

Chaque information a une seule place. Ailleurs, on met un lien.

| Sujet | Fichier |
| --- | --- |
| Ce que fait l'app et comment elle est construite | `README.md` |
| Vision, principes du produit, façon de contribuer | `CONTRIBUTING.md` |
| Règles visuelles et ton des textes | `docs/DESIGN.md` |
| Protection des données, accès | `docs/SECURITY.md` |
| Ce que l'app dit aux familles sur leurs données | `public/confidentialite.html` |
| Tests à lancer selon le changement | `.claude/skills/verify/SKILL.md` |
| Règles de travail et de commit | ce fichier |

Le dépôt est public : aucune information personnelle sur Anthony, sa famille ou les utilisateurs, ni dans les fichiers, ni dans les commits, ni dans les pull requests.

## Avant de changer quelque chose

Les principes du produit sont dans [CONTRIBUTING.md](CONTRIBUTING.md) (« Les principes à respecter ») : gratuit à faire tourner, pas de notation côté enfant, un seul type d'exercice par mission, jamais « parent » pour désigner l'adulte, lisible pour les enfants dys, pas de pistage. Un changement qui en contredit un ne se fait pas sans l'accord d'Anthony.

- Écran, style ou texte affiché : lire [docs/DESIGN.md](docs/DESIGN.md).
- Compte, accès, donnée gardée, route de l'API ou service extérieur : lire [docs/SECURITY.md](docs/SECURITY.md).

## Ce qui va avec un changement

- **Texte de l'app** : écrit en français dans le code, avec sa version anglaise dans `public/js/i18n-en.js`. Passer le skill humanizer (`anthropic-skills:humanizer`) sur les textes modifiés, s'il est disponible.
- **Nouveau fichier dans `public/js/`** : l'ajouter à la liste `modulepreload` de `public/index.html` et à la liste `SHELL` de `public/sw.js`. Une appli de La Récré suit « Créer une appli pour La Récré » dans le README.
- **Schéma D1** : ajouter une migration à la fin de `src/schema.js` et augmenter `SCHEMA_VERSION`. Ne pas modifier une migration déjà en ligne.
- **Changement visible par les guides ou les enfants** : ajouter une entrée en français et en anglais dans `public/js/changelog.js`.
- **Documentation** : la mettre à jour dans la même pull request que le code. Chercher dans les fichiers du tableau ci-dessus ce que le changement rend faux, et le corriger. S'il n'y a rien à changer, le dire dans la pull request.
- **Comportement** : ajouter ou adapter un test dans `tests/`.

## Vérifier et relire

1. Suivre le skill `verify` (`.claude/skills/verify/SKILL.md`) : il dit quels tests lancer selon le changement et quoi regarder.
2. Avant de fusionner une pull request qui change du code, lancer `/code-review medium` dans la session, puis corriger les problèmes confirmés ou expliquer dans la pull request pourquoi on les laisse. Cette revue compte dans l'usage Claude. Ne pas installer de revue automatique dans la CI : elle demande une offre ou une clé API payante.

## Commits

Les messages de commit (titre et corps), y compris ceux des commits de squash, sont écrits en anglais.

Chaque commit doit contenir ce trailer, y compris les commits de squash créés au moment de fusionner une PR :

```
Co-authored-by: Anthony <37835668+avdev4j@users.noreply.github.com>
```

- Au moment de fusionner une PR en squash, ajouter la ligne à la fin du message du commit de squash.
- Le hook `.githooks/commit-msg` l'ajoute tout seul aux commits locaux. Pour l'activer : `git config core.hooksPath .githooks`.
- Le modèle `.gitmessage` le contient aussi : `git config commit.template .gitmessage`.

## README

`README.md` contient deux parties : anglais puis français. Toute modification d'une partie doit être reportée dans l'autre.
