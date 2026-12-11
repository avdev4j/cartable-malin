# Consignes pour travailler sur ce dépôt

## Commits

Chaque commit doit contenir ce trailer, y compris les commits de squash créés au moment de fusionner une PR :

```
Co-authored-by: Anthony <37835668+avdev4j@users.noreply.github.com>
```

- Au moment de fusionner une PR en squash, ajouter la ligne à la fin du message du commit de squash.
- Le hook `.githooks/commit-msg` l'ajoute tout seul aux commits locaux. Pour l'activer : `git config core.hooksPath .githooks`.
- Le modèle `.gitmessage` le contient aussi : `git config commit.template .gitmessage`.

## README

Le README existe en deux langues : `README.md` (français) et `README.en.md` (anglais). Toute modification de l'un doit être reportée dans l'autre.
