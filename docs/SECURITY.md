# Protection des données

L'app garde des données sur des enfants : prénoms, réglages, réponses, et parfois la voix de l'adulte qui les accompagne. Ce fichier dit comment elles sont protégées et quoi vérifier avant un changement. Pour signaler une faille, voir [SECURITY.md](../SECURITY.md). La version destinée aux familles est la page `public/confidentialite.html`.

## Ce qu'on garde

- **Le moins possible.** Un prénom ou un surnom suffit pour un enfant : pas de nom de famille, de date de naissance, d'école ni de diagnostic. On n'ajoute pas de donnée « au cas où ».
- **Pas de compte pour l'enfant.** Il entre avec un code donné par son guide.
- **Pas de pistage**, de publicité ni de script, de police ou d'image venant d'un autre site.
- **La photo d'un texte à lire reste sur l'appareil.** Seul le texte gardé par le guide est envoyé.
- **Les journaux ne contiennent aucune donnée personnelle** (`log` dans `src/http.js`) : ni e-mail, ni prénom, ni réponse, ni identifiant dans les adresses.

## Qui a accès à quoi

| Qui | Comment | Limites |
| --- | --- | --- |
| Guide | E-mail et mot de passe, ou passkey | Seulement ses enfants, ses mots et ses missions |
| Enfant | Code famille et code de l'enfant | Ses missions, ses mots, ses réglages (`src/kid.js`) |
| Assistant IA | Jeton ou OAuth, accepté par le guide avec son mot de passe | Lit l'e-mail du guide, les codes d'accès, les réponses des enfants, les mots et les missions. Peut aussi créer, modifier et supprimer enfants, mots et missions. N'atteint ni les réglages du compte, ni les voix, ni l'administration |
| Superadmin | Compte dont l'e-mail est dans `SUPERADMIN_EMAIL` | L'écran d'administration montre les e-mails, les prénoms et des chiffres, sans les voix ni les réponses. Il permet de désactiver ou de supprimer un compte, et de créer un code de secours, qui ouvre l'accès complet au compte |

Chaque requête SQL sur une donnée de guide ou d'enfant filtre par `parent_id` ou `child_id`, pris dans la session et jamais dans ce que le client envoie. Une donnée d'un autre guide répond comme si elle n'existait pas (404).

## Secrets et essais

- Mots de passe hachés avec PBKDF2 et un sel par compte. Le nombre de tours ne se baisse pas pour gagner du temps de calcul.
- Codes de secours, sessions et jetons sont gardés sous forme d'empreinte SHA-256. Les codes d'accès des enfants et le code famille restent lisibles, car le guide doit pouvoir les retrouver.
- Les secrets sont tirés avec `crypto.getRandomValues` et comparés avec `timingSafeEqual`.
- Cookies `HttpOnly` et `SameSite=Lax`, avec `Secure` en HTTPS.
- Les essais de connexion, de code et de récupération sont comptés avant la vérification (`takeAttempt` dans `src/auth.js`). Une limite ne doit pas permettre de bloquer le compte de quelqu'un d'autre.
- Une action sensible redemande le mot de passe (`checkPassword`).
- Changer le mot de passe annule le code de secours, les passkeys, les assistants reliés et les autres sessions.

## Entrées et navigateur

- L'API n'accepte que du JSON, sauf les enregistrements audio (1 Mo au plus, type vérifié) et l'échange de jetons OAuth, qui suit sa norme.
- Une écriture envoyée depuis un autre site est refusée (`crossSite` dans `src/router.js`).
- Les valeurs passent par `bind()`, jamais collées dans le SQL.
- Les textes saisis s'affichent avec `textContent`, jamais comme du HTML.
- La CSP de `public/_headers` reste stricte. `/vendor/*` a seul le droit de lancer du WebAssembly.
- Chaque compte a des limites (mots, voix, réponses par jour) : la base gratuite est partagée par tous.

## Services extérieurs

L'app tourne chez Cloudflare et n'envoie rien ailleurs par défaut. Selon le navigateur, la voix de l'appareil peut passer par les serveurs de son éditeur ; la page de confidentialité le dit. La voix serveur de Google existe dans le code, éteinte tant que `GOOGLE_TTS_API_KEY` n'est pas définie : elle demande un compte avec facturation, et le mot à dire partirait chez Google. Tout nouveau service extérieur se décide avec Anthony.

## Avant un changement

**Nouvelle donnée ou nouvelle table**

- [ ] Elle est vraiment nécessaire à l'exercice ou au suivi.
- [ ] Elle s'efface avec le compte (`deleteGuide` dans `src/account.js`) et avec l'enfant (`DELETE` dans `src/children.js`).
- [ ] La remise à zéro des stats l'efface, si c'est un résultat.
- [ ] Elle est dans l'export du compte.
- [ ] Si elle reste sur l'appareil, elle s'efface quand l'enfant sort ou que le guide se déconnecte.
- [ ] `public/confidentialite.html` la mentionne, en français et en anglais.

**Nouvelle route**

- [ ] Elle vérifie la session et filtre par guide ou par enfant.
- [ ] On a décidé si un assistant IA peut l'appeler (`viaToken` dans `src/router.js`).
- [ ] Elle a une limite si elle crée des lignes ou vérifie un secret.
- [ ] Un test montre qu'un autre guide n'y a pas accès (`tests/securite-acces.spec.mjs`).

Lancer ensuite `securite`, `securite-acces`, `passkey`, `mcp` et `mcp-oauth`, comme l'indique le skill `verify`.
