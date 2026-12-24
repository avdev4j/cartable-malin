# Data protection

The app stores data about children: first names, settings, answers, and sometimes the voice of the adult who supports them. This file says how that data is protected and what to check before a change. To report a vulnerability, see [SECURITY.md](../SECURITY.md). The version written for families is the `public/confidentialite.html` page.

## What we keep

- **As little as possible.** A first name or a nickname is enough for a child: no last name, date of birth, school or diagnosis. Don't add data "just in case".
- **No account for the child.** They come in with a code given by their guide.
- **No tracking**, ads, or scripts, fonts or images from another site.
- **The photo of a text to read stays on the device.** Only the text the guide keeps is sent.
- **Logs hold no personal data** (`log` in `src/http.js`): no email, first name or answer, and no identifier in the paths.

## Who can access what

| Who | How | Limits |
| --- | --- | --- |
| Guide | Email and password, or passkey | Only their own children, words and missions |
| Child | Family code and child's code | Their missions, words and settings (`src/kid.js`) |
| AI assistant | Token or OAuth, accepted by the guide with their password | Reads the guide's email, the access codes, the children's answers, the words and the missions. Can also create, change and delete children, words and missions. Can't reach the account settings, the voices or the administration |
| Superadmin | Account whose email is in `SUPERADMIN_EMAIL` | The admin screen shows emails, first names and figures, but no voices or answers. It can disable or delete an account, and create a recovery code, which opens full access to the account |

Every SQL query on a guide's or a child's data filters by `parent_id` or `child_id`, taken from the session and never from what the client sends. Another guide's data answers as if it did not exist (404).

## Secrets and attempts

- Passwords are hashed with PBKDF2 and one salt per account. Don't lower the number of rounds to save computing time.
- Recovery codes, sessions and tokens are stored as SHA-256 hashes. Children's access codes and the family code stay readable, because the guide has to be able to look them up.
- Secrets are drawn with `crypto.getRandomValues` and compared with `timingSafeEqual`.
- Cookies are `HttpOnly` and `SameSite=Lax`, and `Secure` over HTTPS.
- Sign-in, code and recovery attempts are counted before the check (`takeAttempt` in `src/auth.js`). A limit must not let someone lock another person's account.
- A sensitive action asks for the password again (`checkPassword`).
- Changing the password cancels the recovery code, the passkeys, the connected assistants and the other sessions.

## Input and browser

- The API only accepts JSON, except for voice recordings (1 MB at most, type checked) and the OAuth token exchange, which follows its standard.
- A write sent from another site is refused (`crossSite` in `src/router.js`).
- Values go through `bind()` and are never pasted into the SQL.
- Typed texts are displayed with `textContent`, never as HTML.
- The CSP in `public/_headers` stays strict. Only `/vendor/*` may run WebAssembly.
- Every account has limits (words, voices, answers per day), because everyone shares the free database.

## Outside services

The app runs on Cloudflare and sends nothing elsewhere by default. Depending on the browser, the device's voice may go through its vendor's servers; the privacy page says so. Google's server voice exists in the code but stays off until `GOOGLE_TTS_API_KEY` is set: it needs an account with billing, and the word to say would go to Google. Any new outside service is decided with Anthony.

## Before a change

**New data or new table**

- [ ] The exercise or the progress tracking really needs it.
- [ ] It is deleted with the account (`deleteGuide` in `src/account.js`) and with the child (`DELETE` in `src/children.js`).
- [ ] Resetting the stats deletes it, if it is a result.
- [ ] It is part of the account export.
- [ ] If it stays on the device, it is erased when the child leaves or the guide signs out.
- [ ] `public/confidentialite.html` mentions it, in French and in English.

**New route**

- [ ] It checks the session and filters by guide or by child.
- [ ] We decided whether an AI assistant may call it (`viaToken` in `src/router.js`).
- [ ] It has a limit if it creates rows or checks a secret.
- [ ] A test shows that another guide has no access to it (`tests/securite-acces.spec.mjs`).

Then run `securite`, `securite-acces`, `passkey`, `mcp` and `mcp-oauth`, as the `verify` skill says.
