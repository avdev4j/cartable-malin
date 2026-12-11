# Consignes pour travailler sur ce dépôt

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
