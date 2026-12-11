# Cartable Malin 🎒

[Français](README.md) · **English**

Your clever school bag: homework, made fun. A playful homework helper for children with dyslexia and dysgraphia.

## Languages

The app works in French and in English.
- Each adult picks the app language on their own device, in My account or on the sign-in screen. Without a choice, the app follows the browser's language.
- Each child has their own language, set in their page.
- Each word has a language (French or English), and a mission only uses words of one language, Today's mission included. The voice, the extra letters and the suggested words follow the word's language.
- About 240 English starter words (Reception to Year 2) come with every account, alongside the French ones, with « a » / « an » shown ready-made. English words are split into syllables too.

## How it works

**The guide's HQ** (email and password account). The guide is the adult who prepares the missions: a parent, a speech therapist, a teacher, and so on.
- **🚀 Getting started**: until the guide has launched a first child, the Missions tab shows 3 steps. Add a child (a first name is enough; the avatar and settings can be changed later), prepare a mission (pick its words, or « ⚡ Try it with 6 words » in one click), then play it right here or create the child's access. After each new mission, a box offers to play it straight away or to create the child's access. The mission form folds the level, mode and options under « ⚙️ Mission settings », with a summary. The child picker only appears when there is more than one child.
- **My account** (⚙️ next to the email): a **recovery code** is given at sign-up. It lets the guide choose a new password (« Forgot your password? ») and works only once. The guide can also change their password, **download their data** (JSON), **delete their account** and choose the app language. See the [privacy page](public/confidentialite.html) (in French).
- **Children**: first name and avatar (both editable). Settings come in four groups:
  - 📖 Reading help: Andika, OpenDyslexic or Lexend font, letter size, spaced letters, look-alike letters in color, colored syllables, lowercase;
  - 🎨 Screen: cream, pastel, white or high-contrast background, calm mode;
  - 🔊 Sounds and voice: instructions read aloud, sound effects;
  - ⏱️ Pace: short sets, the child moves on to the next word by themselves.

  **📊 Stats** show the number of missions, the average success rate, **🌟 Review** (boxes 1 to 5 and a « ▶ Play today's mission » button), **📈 Week by week** (words played and share succeeded), **🔎 Types of mistakes** (letter order, mirror letters b/d/p/q, similar sounds f/v t/d…, others, with examples), **success by word group**, the hardest words, how the child felt, a « 🗑 Reset the stats » button, and a read-only **Mission history**. For each word, the history shows the first answer with mistakes underlined, the number of tries and the light bulbs used.
- **🔑 Child access**: a random code, or one picked by the guide (at least 6 letters or digits, unique), or a direct link lets the child open their missions without the guide's account. The link is also shown as a QR code that a tablet can scan with its camera. The device stays signed in. « New code » or « 🚫 Remove access » signs devices out.
- **Words**: more than 400 French words and about 240 English words come with every new account (French nouns with their article, as in « la girafe »; English nouns with « a » or « an »), with their silent letters marked. They are sorted into word groups: grade level (CP, CE1, CE2, CM for French, Reception, Year 1, Year 2 for English), sound (« son oi », « sound sh »…), theme (animals, school…) and sight words. Guides can add their own words, create their own groups (e.g. « spelling test 12 »), filter by group, and put all the words on screen into a group at once. Tapping a letter marks it as **silent** (shown greyed out to the child). 🎙 records the guide's voice, which is what the child hears. « 🎙 Record my voice » goes through the displayed words that have no recording yet, one after another. The mission form flags words with no recorded voice. Each word exists only once per language (case and spaces are ignored; « où » and « ou » stay two different words, and « orange » can exist in both languages).
- **🏷 My word groups** (in the « 🔤 Words and groups » tab, folded at the top): the list of groups. Opening a group lets the guide rename it, delete it (the words stay), add or remove words (search or direct creation), and **create a mission with its words**.
- **🌟 Today's mission** (Leitner boxes): every word played goes into a box. A word solved on the first try with no help moves up one box and comes back later (after 1, 2, 4, 8 or 16 days). A word solved with help, or played in a « The right word out of 3 » or « Put the syllables together » mission, stays in its box. A missed or skipped word goes back to box 1. Words due for review (10 at most, weakest first, all in one language) make up a « Today's mission » at the top of the child's list, on every day that has some. In the child's page, « ⏩ Skip to the next day » moves their reviews forward one day, for testing.
- **🛡 Superadmin**: the account whose email is set in the Cloudflare secret `SUPERADMIN_EMAIL` sees the Admin tab. It holds an overview (guides who used the app in the last 7 and 30 days, active children, missions by type, words played and share succeeded over 8 weeks, how children felt). The superadmin can create a guide account with a temporary password (the guide picks a new one at first sign-in and then gets their recovery code), list guides, open a guide's page (their children and stats), deactivate and reactivate a guide (nothing is deleted; the guide and their children can no longer sign in), issue a new recovery code to a locked-out guide, and delete an account. Nobody can become superadmin from inside the app.
- **🆕 What's new** (link at the top of the HQ): the list of changes, newest first. A dot marks news not yet seen on this device. Add entries to `public/js/changelog.js` with every release.
- **Missions** (editable, ⧉ to duplicate): for one child, words picked with a search (autocomplete, and direct creation if the word does not exist yet) and filters by word group (« ＋ Add the N words found »), a level, the option to build the article too, and a mode. A long mission is split into sets of about 10 words, with a summary after each set.
  Levels: *With help* (the word's letters plus a 💡 light bulb that places the next letter), *Normal* (the word's letters), *Advanced* (extra letters, mostly letters that are easy to mix up).
  Modes:
  1. *Instant feedback*: wrong letters turn red and correct ones stay in place. The child fixes the word before moving on.
  2. *Non-stop*: the child goes through the words, and the results show at the end of the set.

- **Activities** (one per mission, never mixed):
  - 🔤 *Build the word*;
  - 🧩 *Missing letters*: some letters are already in place, and the child is asked to find the silent letters first;
  - 👀 *The right word out of 3*: the child listens, then picks the correct spelling among likely mistakes (similar sound, mirror letter, swapped letters, missing silent letter);
  - 🧱 *Put the syllables together*: several words per screen, each with its own 🔊. Their syllables are mixed up and the child rebuilds each word. The guide picks 2 to 5 words per screen at most (3 by default), and words are spread as evenly as possible: 5 words with a maximum of 3 give 3 then 2. With help, the light bulb places the next syllable. In advanced level, extra syllables are drawn from likely mistakes;
  - ✖️ *Times tables*: chosen tables, 10, 20 or 30 questions, 3 answers to choose from.
- **📚 Step-by-step path** (a word activity): the same word list practised in 2 to 4 steps, each with its own activity and level (by default: 👀 the right word out of 3, 🧩 missing letters with help, 🔤 build the word at normal level). The child goes through the steps in one session. Between two steps, they can carry on or take a break and pick up later at the next step. The child says how it felt at the end of the path. A mission's 📚 button creates a path with its words. Only the last step moves words between review boxes. Today's mission becomes a path when some words are in box 1 or 2 (the right word out of 3 and missing letters for those words, then every word to build, 8 words at most).
- **📒 Sticker album**: one sticker for each day the child plays. The app rewards regular practice, with no grades and no streak to lose. The album is on the child's screen and in their page.

**The child's game** (« ▶ Play » on a mission, or « 🧒 I'm a child » plus a code)
- On the very first tile word, an animated hand shows the gesture (tap or drag a letter into a slot), once per child and per device. It never shows in calm mode, and does not move if the device asks for reduced motion.
- On the child's screen, the first mission to do is highlighted (« 👉 Start with this one »). Before starting, 2 or 3 pictures show what they are going to do (e.g. 🔊 I listen to the word, 🔤 I put the letters in order, ✔ I check).
- **⏭ Skip this word** when the child is stuck: the word is shown (in instant feedback mode), counted as needing review, and marked "skipped" in the history.
- The **Aa** button changes the font, letter size, background and aids during the session (b d p q in color, syllables in color, see the word first, sound effects), grouped as in the HQ. The choices are kept for the next sessions.
- 🔊 plays the word. No grades or stars, only animated encouragement. Letter tiles are dragged with a finger or the mouse (or tapped to drop into the first empty slot). The first letter is a capital, silent letters are greyed out, and there is a big « Check » button.
- The article is already written (« La » followed by slots for « girafe », or « A » followed by slots for « dog »): the child builds the noun, unless the mission asks to build the article too.
- On a computer keyboard: typing a letter drops it into the first empty slot, Backspace removes it, Enter checks.
- Wrong letters are marked ✗ (dotted border) and correct ones ✓, so color is not the only cue.
- At the end of each set: a summary, then **➡ Next set**, **✏️ Fix the missed words** or **🔁 Try everything again**. At the end of the mission, **🏁 Finish** leads to the feeling check. Missed words come back in Today's mission.
- At the end of the mission: self-assessment on 5 levels (very hard to very easy).

Voice used: the guide's recording, otherwise a server voice if `GOOGLE_TTS_API_KEY` is set, otherwise the browser's speech synthesis, in the word's language.

## Technical notes

- `public/`: the interface (HTML, CSS, JS modules with no dependencies).
- Translations: texts are written in French in the code, and `public/js/i18n-en.js` holds their English version (key: the French text). A missing translation falls back to French. Starter word lists are in `public/js/wordlists.js`.
- `src/index.js`: Cloudflare Worker, JSON API under `/api/*`, **D1** database (binding `DB`), schema created automatically. Passwords are hashed (PBKDF2); the session is kept in an HttpOnly cookie.
- The D1 database is created automatically on first deploy (Wrangler automatic provisioning).
- Passkeys (WebAuthn, `@simplewebauthn/server`): the guide adds one in My account, then signs in with « 🔑 Sign in with a passkey », with no email or password.
- Security: sign-in attempts are rate limited (guide, child code, recovery code; 429 beyond the limit), security headers (`public/_headers` for the app, strict CSP), and the API accepts JSON only.
- Installable app (PWA): `manifest.webmanifest`, `sw.js` (network first, local copy when offline), icons in `public/icons/`.
- Versioned schema (`meta` table, `schema_version`): each migration runs only once. Structured logs (Workers Logs, free) for errors and migrations.
- Voice recordings are stored in D1, because R2 would require turning on Cloudflare billing.
- Cloudflare free quotas (D1: 5 million rows read and 100,000 written per day): every query goes through an index and never scans other guides' data. `bench/` measures rows read and written per call (`npx wrangler dev -c bench/wrangler.jsonc --port 8799 --persist-to bench/state`, then `node bench/run.mjs 20`).
- Playwright end-to-end tests in `tests/` (`npm test`), run by GitHub Actions on every push.
- Visual check (`tests/visuel.spec.mjs`): the main pages are opened on a phone (360 px) and a desktop (1366 px). The test fails if two blocks overlap or touch, if a button or text overflows, if the page is wider than the screen, or if "null" is displayed. Screenshots of every page are in the `captures-ecran` artifact of each GitHub Actions run.

```bash
npm install
npm run dev     # http://localhost:8787 (local D1 database)
npx playwright install chromium && npm test   # tests (local Worker on port 8788, empty database)
npm run deploy
```

Automatic deployment: every push to `main` is deployed by Cloudflare (Workers Builds).

## Contributing

Every commit carries the line `Co-authored-by: Anthony <37835668+avdev4j@users.noreply.github.com>`, PR squash commits included. See [CLAUDE.md](CLAUDE.md) (in French). To add it automatically: `git config core.hooksPath .githooks`.

When you change the README, update both languages: [README.md](README.md) (French) and this file.

## License

Cartable Malin is free software under the [GNU AGPL v3](LICENSE) license (AGPL-3.0-only). You can use, modify and share it. If you put a modified version online, you must publish its source code under the same license.
