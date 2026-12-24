# Règles visuelles

Ces règles valent pour tout ce que l'app affiche. Elles décrivent ce que fait déjà `public/style.css` et ce qu'un nouvel écran doit respecter. Les principes du produit sont dans [CONTRIBUTING.md](../CONTRIBUTING.md).

## Pour qui on dessine

L'enfant peut lire lentement, confondre des lettres, se fatiguer vite ou perdre le fil. Il joue souvent sur un téléphone, au doigt. Quand deux solutions se valent, on garde celle qui demande le moins de lecture.

## Un écran d'enfant

- **Une seule chose à faire.** L'exercice occupe l'écran. Les réglages sont derrière ⚙️.
- **Le bouton principal se voit sans défiler**, y compris sur un petit téléphone ou un téléphone couché. Valider est gros et vert (`.btn-validate`).
- **Des consignes courtes**, qu'on peut écouter. Une nouvelle consigne fixe s'ajoute aux phrases que le guide peut enregistrer (`PHRASE_BASE_KEYS` dans `src/audio.js`, texte dans `public/js/say.js`).
- **On peut passer** un mot ou un calcul, et mettre la mission en pause.
- **Pas de score** : ni étoiles, ni points, ni vies, ni classement, ni chrono qui fait perdre. L'album d'autocollants garde les jours joués, pas les réussites.
- **Une erreur se corrige sans reproche.** On montre où regarder, puis l'enfant réessaie.

## Lettres et mots

- Les mots à travailler utilisent `--font-letters`, jamais une police fixée dans une règle à part. L'enfant choisit Andika, Lexend ou OpenDyslexic.
- Première lettre en majuscule, sauf si le réglage « minuscules » est actif.
- Les lettres muettes sont grisées, avec des rayures et une bordure en pointillés : on les reconnaît sans la couleur.
- b, d, p, q, m et n ont chacun leur couleur quand l'aide est active : bleu, rouge, vert, orange, violet, bleu-vert. Ces couleurs ne changent pas d'un écran à l'autre.
- Un mot n'est jamais coupé en fin de ligne ni tronqué.
- Une appli de La Récré prend ses lettres et leurs classes dans `ctx.letters()` et `ctx.tileClass()`, pour suivre les mêmes réglages.

## Réglages de l'enfant

Un nouvel écran doit marcher avec chacun de ces réglages, à vérifier un par un :

| Réglage | Classe sur `body` | À vérifier |
| --- | --- | --- |
| Police | `font-andika`, `font-lexend`, `font-opendyslexic` | OpenDyslexic est plus large : rien ne déborde |
| Taille A, A+, A++ | `size-…` | Les tailles de texte passent par `--ui-scale` et `--ui-fit` |
| Fond | `theme-cream`, `theme-pastel`, `theme-white`, `theme-contrast` | Le texte utilise `--ink`, noir en Contraste |
| b/d/p/q, syllabes, sons en blocs | `mirror-on`, `syll-on`, `gph-on` | Les aides se cumulent sans se cacher |
| Lettres espacées | `spacing-on` | Les mots longs tiennent à l'écran |
| Mode calme | `calm` | Ni confettis, ni animation, ni son d'erreur |

L'app respecte aussi le réglage de l'appareil qui réduit les animations (`prefers-reduced-motion`).

## Couleurs et boutons

- Les couleurs viennent des variables de `:root` dans `public/style.css`. On n'en ajoute une que si aucune ne convient.
- Une couleur ne porte jamais seule une information : on ajoute une forme, une bordure, un mot ou une icône. Une lettre fausse, par exemple, a aussi une bordure en pointillés plus épaisse.
- Les contrastes respectent WCAG 2.2 AA. `tests/accessibilite.spec.mjs` les vérifie avec axe.
- Un bouton isolé qu'on touche fait au moins 44 px de côté.
- Les boutons ont un nom lisible par un lecteur d'écran, et tout l'exercice se fait aussi au clavier.

## Mise en page

- On dessine d'abord pour 360 px de large, puis on vérifie à 1366 px.
- Rien ne se chevauche, ne se colle ni ne dépasse de l'écran. `tests/visuel.spec.mjs` le contrôle et garde une capture de chaque page.
- Polices, images et scripts sont servis par l'app. Rien ne vient d'un autre site.

## Textes

- L'app tutoie, avec des phrases courtes et des mots courants.
- L'adulte est « le guide » ou « l'adulte ». Il peut être parent, professionnel de santé ou enseignant.
- Chaque texte existe en français et en anglais.
- Un message d'erreur dit ce qui se passe et quoi faire ensuite.
