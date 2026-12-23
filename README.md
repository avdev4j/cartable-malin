# Cartable Malin 🎒

[English](#english) · [Français](#français)

## English

Your clever school bag: homework, made fun. A playful homework helper for children with dyslexia and dysgraphia. Several tools also help children with attention difficulties (such as ADHD): one sentence or one paragraph at a time, the line being read highlighted, short sets, calm mode, listening. They make the work easier; they are not a treatment.

### Languages

The app works in French and in English.
- Each adult picks the app language on their own device, in My account or on the sign-in screen. Without a choice, the app follows the browser's language.
- Each child has their own language, set in their page.
- Each word has a language (French or English), and a mission only uses words of one language, Today's mission included. The voice, the extra letters and the suggested words follow the word's language.
- About 240 English starter words (Reception to Year 2) come with every account, alongside the French ones, with « a » / « an » shown ready-made. English words are split into syllables too.

### How it works

**The guide's HQ** (email and password account). The guide is the adult who prepares the missions: a parent, a speech therapist, a teacher, and so on.
- **🚀 Getting started**: until the guide has launched a first child, the Missions tab shows 3 steps. Add a child (a first name is enough; the avatar and settings can be changed later), prepare a mission (pick its words, or « ⚡ Try it with 6 words » in one click), then play it right here or create the child's access. After each new mission, a box offers to play it straight away or to create the child's access. The mission form folds the level, mode and options under « ⚙️ Mission settings », with a summary. The child picker only appears when there is more than one child.
- **My account** (⚙️ next to the email): a **recovery code** is given at sign-up. It lets the guide choose a new password (« Forgot your password? ») and works only once. The guide can also change their password, **download their data** (JSON) and their voice recordings (ZIP), **delete their account** and choose the app language. See the [privacy page](public/confidentialite.html) (in French).
- **Children**: first name and avatar (both editable). Settings come in four groups:
  - 📖 Reading help: Andika, OpenDyslexic or Lexend font, letter size, spaced letters, look-alike letters in color, colored syllables, sound blocks, lowercase;
  - 🎨 Screen: cream, pastel, white or high-contrast background, calm mode;
  - 🔊 Sounds and voice: instructions read aloud, sound effects;
  - ⏱️ Pace: short sets, the child moves on to the next word by themselves.

  **📊 Stats** show the number of missions, the share of words right with no help (words found with the light bulb are counted next to it) and of sums right, **🌟 Review** (boxes 1 to 5 and a play button, for words and for sums), **📈 Week by week** (one chart for words, one for sums), **🔎 Types of mistakes** (letter order, mirror letters b/d/p/q, similar sounds f/v t/d…, a missing or extra letter, others, with examples), **success by word group**, the hardest words, how the child felt, a « 🗑 Reset the stats » button, and a read-only **Mission history**. For each word, the history shows the first answer with mistakes underlined, the number of tries and the light bulbs used.
- **🔑 Child access**: a random code, or one picked by the guide (at least 6 letters or digits, unique within the account), lets the child open their missions without the guide's account. Each account has a family code: the child's direct link carries the family code and the child's code, and is also shown as a QR code that a tablet can scan with its camera. The device stays signed in and keeps the family code, so the child only gives their own code to come back. Without the link, the family code is typed once on the device. « New code » or « 🚫 Remove access » signs devices out.
- **Words**: more than 400 French words and about 240 English words come with every new account (French nouns with their article, as in « la girafe »; English nouns with « a » or « an »), with their silent letters marked. They are sorted into word groups: grade level (CP, CE1, CE2, CM for French, Reception, Year 1, Year 2 for English), sound (« son oi », « sound sh »…), theme (animals, school…) and sight words. Guides can add their own words, create their own groups (e.g. « spelling test 12 »), filter by group, and put all the words on screen into a group at once. Tapping a letter marks it as **silent** (shown greyed out to the child). 🎙 records the guide's voice, which is what the child hears. « 🎙 Record my voice » goes through the displayed words that have no recording yet, one after another. The mission form flags words with no recorded voice. Each word exists only once per language (case and spaces are ignored; « où » and « ou » stay two different words, and « orange » can exist in both languages).
- **🏷 My word groups** (in the « 🔤 Words and groups » tab, folded at the top): the list of groups. Opening a group lets the guide rename it, delete it (the words stay), add or remove words (search or direct creation), and **create a mission with its words**.
- **🌟 Today's mission** (Leitner boxes): every word played goes into a box. A word solved on the first try with no help moves up one box and comes back later (after 1, 2, 4, 8 or 16 days). A word solved with help, or played in a « The right word out of 3 » or « Put the syllables together » mission, stays in its box. A missed or skipped word goes back to box 1. Words due for review (10 at most, weakest first, all in one language) make up a « Today's mission » at the top of the child's list, on every day that has some. Sums from the times tables follow the same boxes, and those due make up a separate mission, « Today's sums », played the way the child's last times table mission was. In the child's page, « ⏩ Skip to the next day » moves their reviews forward one day, for testing.
- **🛡 Superadmin**: the account whose email is set in the Cloudflare secret `SUPERADMIN_EMAIL` sees the Admin tab. It holds an overview (guides who used the app in the last 7 and 30 days, active children, missions by type, words played and share succeeded over 8 weeks, how children felt). The superadmin can create a guide account with a temporary password (the guide picks a new one at first sign-in and then gets their recovery code), list guides, open a guide's page (their children and stats), deactivate and reactivate a guide (nothing is deleted; the guide and their children can no longer sign in), issue a new recovery code to a locked-out guide, and delete an account. Nobody can become superadmin from inside the app: sign-up with that email is refused, so create the account first, then set the variable.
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
- **📖 Read a text** (a mission of its own, under "Reading"): the guide pastes a text, or takes a photo of the page with "📷 Scan a page". The photo is read in the browser (Tesseract.js) and never leaves the device. Before reading, the app evens out shadows and contrast, and turns the page upright if it was taken sideways. Unsure words (often specks from a shadow) are dropped, and line breaks are kept, so a poem keeps its lines. The guide then checks the text. The guide picks how the text looks: shown all at once, one paragraph or one sentence at a time, font, letter size, space between lines and between words, colored syllables, b d p q in color, sound blocks, spaced letters, every other line on a colored background. A preview shows the result. The child reads page by page (a child who stops partway can carry on from the same page later), touches a word to hear it (its line is highlighted), and 🔊 reads the page sentence by sentence. With ⚙️ the child can still change the font, size and colors for this reading only. There is no score: the history keeps the words the child asked to hear, and readings do not count in the word success rate.
- **📚 Step-by-step path** (a word activity): the same word list practised in 2 to 4 steps, each with its own activity and level (by default: 👀 the right word out of 3, 🧩 missing letters with help, 🔤 build the word at normal level). The child goes through the steps in one session. Between two steps, they can carry on or take a break and pick up later at the next step. The child says how it felt at the end of the path. A mission's 📚 button creates a path with its words. Only the last step moves words between review boxes. Today's mission becomes a path when some words are in box 1 or 2 (the right word out of 3 and missing letters for those words, then every word to build, 8 words at most).
- **📒 Sticker album**: one sticker for each day the child plays. The app rewards regular practice, with no grades and no streak to lose. The album is on the child's screen and in their page. It stays when the guide resets the stats.
- **🛝 Playtime** (« La Récré » in French): games the child can open whenever they like, separate from missions. Each game is an app. Every app is installed by default, and the child's page lists them with what the child has done in each. The guide can uninstall an app for one child and reinstall it later; what the child grew in it is kept. Games use the words from the child's missions and reviews (in their language), or the first-level starter words if there are too few. They don't change the review boxes or the mission stats. The « 📖 Playtime: why and how » sheet, in the same section, explains the goal, how the games are built, the studies they rely on (with links) and their limits.

**The child's game** (« ▶ Play » on a mission, or « 🧒 I'm a child » plus a code)
- On the very first tile word, an animated hand shows the gesture (tap or drag a letter into a slot), once per child and per device. It never shows in calm mode, and does not move if the device asks for reduced motion.
- On the child's screen, the first mission to do is highlighted (« 👉 Start with this one »). Before starting, 2 or 3 pictures show what they are going to do (e.g. 🔊 I listen to the word, 🔤 I put the letters in order, ✔ I check).
- **⏭ Skip this word** when the child is stuck: the word is shown (in instant feedback mode), counted as needing review, and marked "skipped" in the history.
- **Sound blocks** (off by default): an arc joins letters that make one sound (« ch », « ou », « eau » in French; « sh », « ee », « igh » in English). When most of the mission's words share a sound tag (« son ou », « sound sh »…), that sound has a thicker orange arc. At the With help level of « Rebuild the word », these graphemes become single tiles; at the other levels the arc appears once the word is found. Graphemes come from simple school rules in `public/js/graphemes.js`. If a word is split wrongly, the guide fixes it in the word list with the ⌒ button (join or separate two letters, or go back to the automatic split).
- The **Aa** button changes the font, letter size, background and aids during the session (b d p q in color, syllables in color, sound blocks, see the word first, sound effects), grouped as in the HQ. The choices are kept for the next sessions.
- 🔊 plays the word. No grades or stars, only animated encouragement. Letter tiles are dragged with a finger or the mouse (or tapped to drop into the first empty slot). The first letter is a capital, silent letters are greyed out, and there is a big « Check » button.
- The article is already written (« La » followed by slots for « girafe », or « A » followed by slots for « dog »): the child builds the noun, unless the mission asks to build the article too.
- On a computer keyboard: typing a letter drops it into the first empty slot, Backspace removes it, Enter checks.
- Wrong letters are marked ✗ (dotted border) and correct ones ✓, so color is not the only cue.
- At the end of each set: a summary, then **➡ Next set**, **✏️ Fix the missed words** or **🔁 Try everything again**. At the end of the mission, **🏁 Finish** leads to the feeling check. Missed words come back in Today's mission.
- At the end of the mission: self-assessment on 5 levels (very hard to very easy).

**Playtime** (« 🛝 Playtime » on the child's screen, next to « 🎯 My missions »)
- A grid of big icons, one per installed app. 🔈 reads the game's name and what it's about.
- 🌷 *The Word Garden* (built on « Build the word »): the child hears a word and plants its seed letters in the furrow, in order. If the word is right, a flower grows with the word written under it. Seeds in the wrong place go back into the bag, and the right ones stay planted. « 💡 One seed » plants the next correct letter, and « ⏭ Skip this word » shows the word. A game has 10 words. The garden keeps its last 60 flowers from one game to the next. There's no score and no timer.
- 🚗 *The Letter Road* (words) and 🏎️ *The Sum Road* (maths): a 3D driving game (WebGL), seen from behind the car, on a road with bends and hills. On a device without WebGL the road is drawn in 2D. The child steers continuously (arrow keys, finger, ◀ ▶ buttons, or tilting the phone). Gates carry the answers and the car must go under the right one: the next letter of the word heard, or the result of the sum. The car slows down by itself before each gate to leave time to read. Cones and puddles slow it down without ever damaging it. A right gate gives a short boost. The landscape changes every 3 words (forest, beach, mountains, night). At the end of a game the car reaches a place and the child keeps a postcard of it (the last 30).
- 🚀 *The Word Rocket* (words) and 🛸 *The Sum Rocket* (maths): a space shooter drawn in a canvas. The rocket moves freely and fires (Space, 🔥, or a tap on the screen). Rocks carrying the answers come down and float in front of the rocket until the child hits the right one: the word heard (the other rocks carry other words from their list, never a misspelt word) or the result of the sum. The right rock bursts and becomes a planet in the child's galaxy (the last 60). Bloups, small round creatures, pass by in waves: a shot sends them away in sparks, and they never hurt. The space changes sector every 4 questions, and the last question of a sector comes out of a big sleepy rock.
- 🧩 *The Word Puzzle* (words) and 🖼️ *The Sum Puzzle* (maths): a jigsaw drawn in a canvas. A picture is cut into real jigsaw pieces, and each space of the frame waits for one piece. In the word puzzle, each row is a word: the child hears it and puts its letters in order (capital first letter, greyed silent letters, b/d/p/q colours). In the sum puzzle, each space shows a sum and each piece carries an answer; touching a sum reads it aloud. The child drags a piece, or touches it and then its space. A piece in the right place snaps in and shows its part of the picture; anywhere else, it slides back to the tray. All tray pieces have the same shape, so only the letter or number tells where they go. « 💡 One piece » places a piece, and « ⏭ Skip this word » fills the row and reads the word. A puzzle has up to 5 words or 9 sums, all with different answers. The pictures (sea, castle, forest, space, mountains, hot-air balloons, under the sea, farm) are drawn by the code, and each finished picture goes into the child's album (the last 30). No score, no lives, no timer.
- In the four road and rocket games nothing is ever lost: a wrong answer greys out and the same question comes back. No score, no lives, no timer. Answers are written in the child's font, with b/d/p/q colours and greyed silent letters, and the voice reads the word. The child can pause and pick a speed (🐢 Easy, 🐇 Normal, 🚀 Fast). Calm mode slows everything and turns off shaking and sparks. Maths games ask first for additions, subtractions (up to 20) or a times table. For keyboard and screen reader users, the answers are also buttons, reached with Tab.

Voice used: the guide's recording, otherwise a server voice if `GOOGLE_TTS_API_KEY` is set, otherwise the browser's speech synthesis, in the word's language.

**📴 Without internet** (on the child's side)
- Each time the child's screen opens with internet, the device saves their missions (every step of a path), Today's mission, Playtime with 50 words for its games, the guide's recordings and the fonts.
- Without a network, the child plays these missions and Playtime as usual, with a calm « 📴 No internet » banner. Results, the feeling check, settings and Playtime saves wait on the device and are sent when the internet comes back, dated when the child played (30 days back at most). Each send carries an id, so a send repeated after a cut is counted only once.
- New or changed missions need the internet. So does the very first sign-in on a device, and the whole HQ.
- In the guide's history, a game played offline shows « 📴 Offline ». The child's page shows when their device last updated its missions. « Leave » warns the child if games are still waiting to be sent.
- On iPhone and iPad, add the app to the Home Screen: Safari may otherwise erase a site's data after 7 days without opening it.

### AI assistant (MCP server)

An AI assistant (Claude, or any MCP client) can work on a guide's account: prepare missions, manage words, tags and children, and read a child's stats and history to sum up their progress. There are no admin tools: the superadmin manages other accounts in the app only.

- In My account, « 🤖 AI assistant » creates an access token (the password is asked again). The token is shown once; the list shows when each one was last used, and each can be removed.
- Server address: `https://<your-site>/api/mcp` (Streamable HTTP transport), with the header `Authorization: Bearer <token>`.
- Claude Code: `claude mcp add --transport http cartable-malin https://<your-site>/api/mcp --header "Authorization: Bearer <token>"`.
- claude.ai (custom connector) and other clients that support OAuth: add `https://<your-site>/api/mcp` as the server address and connect. The app opens « Authorize an AI assistant »: the guide signs in, then accepts (the password is asked again) or declines. The page shows where the browser goes back to; the name the assistant gives is not verified. The access then shows in My account, where it can be removed.
- Tools: `get_account`, `list_children`, `create_child`, `update_child`, `delete_child`, `set_child_access`, `get_child_progress`, `get_child_history`, `reset_child_stats`, `list_words`, `list_tags`, `add_words`, `update_word`, `tag_words`, `delete_word`, `list_missions`, `get_mission`, `create_mission`, `update_mission`, `delete_mission`.
- `create_mission` takes words by id, by text (missing words are added to the account) or by tag. A child can be named by their first name.
- Every tool goes through the app's own API, with the same checks and limits. The token never reaches the account settings (password, recovery code, passkeys, tokens, deletion) or the recorded voices.
- A disabled account loses its access. Recovering an account with the recovery code removes all its tokens.

### Technical notes

- `public/`: the interface (HTML, CSS, JS modules with no dependencies). In `public/js/`, `game/` has one file per activity and `dashboard/` one file per tab. A new file goes in the `modulepreload` list of `index.html` and in the `SHELL` list of `sw.js`.
- Translations: texts are written in French in the code, and `public/js/i18n-en.js` holds their English version (key: the French text). A missing translation falls back to French. Starter word lists are in `public/js/wordlists.js`.
- `src/mcp.js`: MCP server (JSON-RPC, stateless), protocol versions 2025-03-26 to 2026-07-28.
- OAuth 2.1 for the MCP server, in `src/oauth.js`: discovery (`/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`), client registration (RFC 7591, public clients only), authorization code with PKCE S256, access token for 1 hour and refresh token for 60 days, replaced at each refresh; if an already replaced refresh token comes back, the access is removed. Codes are single use and expire after 10 minutes. Clients registered more than 30 days ago that no guide authorized are deleted. Changing the password removes every token and OAuth access.
- `src/`: Cloudflare Worker, one file per topic (`router.js` lists the API routes, then `words.js`, `missions.js`, `results.js`, `kid.js`, `auth.js`…), JSON API under `/api/*`, **D1** database (binding `DB`), schema created automatically. Passwords are hashed (PBKDF2); the session is kept in an HttpOnly cookie.
- The D1 database is created automatically on first deploy (Wrangler automatic provisioning).
- Passkeys (WebAuthn, `@simplewebauthn/server`): the guide adds one in My account (the password is asked again), then signs in with « 🔑 Sign in with a passkey », with no email or password. User verification is required (fingerprint, face or PIN).
- Security: sign-in attempts are rate limited (guide, child code, recovery code; 429 beyond the limit). A device already signed in to the account (cookie kept for a year) is not blocked by the per-email limit, only by the per-IP one. Also: security headers (`public/_headers` for the app, strict CSP), and the API accepts JSON only.
- Installable app (PWA): `manifest.webmanifest`, `sw.js` (network first, local copy when offline; fonts and voices from the local copy), icons in `public/icons/`.
- Offline: `public/js/offline.js` keeps the child's pack (`GET /api/kid/offline`) in IndexedDB and queues what the child sends (`send_id` for duplicates, `played_ago` for the date, `kid_sends` table on the server).
- Photo text recognition: Tesseract.js 7 (Apache-2.0) is served by the app itself from `public/vendor/tesseract-7.0.0/` (engine and French and English language data, see the README there). It is only loaded when the guide scans a page. Only `/vendor/*` may run WebAssembly (`'wasm-unsafe-eval'` in its own CSP), and the service worker does not cache those files.
- Versioned schema (`meta` table, `schema_version`): each migration runs only once. Structured logs (Workers Logs, free) for errors and migrations.
- Voice recordings are stored in D1, because R2 would require turning on Cloudflare billing.
- Cloudflare free quotas (D1: 5 million rows read and 100,000 written per day): every query goes through an index and never scans other guides' data. `bench/` measures rows read and written per call (`npx wrangler dev -c bench/wrangler.jsonc --port 8799 --persist-to bench/state`, then `node bench/run.mjs 20`).
- Playwright end-to-end tests in `tests/` (`npm test`), run by GitHub Actions on every push, in Chromium and in WebKit, Safari's engine (`npx playwright install webkit`, then `npm run test:safari`). Sound and 3D still need a check on a real iPhone.
- Visual check (`tests/visuel.spec.mjs`): the main pages are opened on a phone (360 px) and a desktop (1366 px). The test fails if two blocks overlap or touch, if a button or text overflows, if the page is wider than the screen, or if "null" is displayed. Screenshots of every page are in the `captures-ecran` artifact of each GitHub Actions run.

```bash
npm install
npm run dev     # http://localhost:8787 (local D1 database)
npx playwright install chromium && npm test   # tests (local Worker on port 8788, empty database)
npm run deploy
```

Automatic deployment: every push to `main` is deployed by Cloudflare (Workers Builds).

### Making an app for Playtime

A Playtime app is one folder in `public/apps/`. Start from the sample app in `public/apps/modele/`, which is not in the catalogue. Code shared by several apps lives in `public/apps/commun/`, which is not an app: the four road and rocket games use its canvas game engine (`moteur.js`: game loop, controls, pause, speed, sparks), the two games themselves (`course.js`, `fusee.js`), the 3D view of the road (`course3d.js`, with the part of three.js it needs in `vendor/`, MIT, loaded only when a road game opens) and the word and sum questions (`sources.js`). The two puzzles use `puzzle.js` (cutting, dragging, tray, album) and the pictures drawn in `images.js`.

1. Copy `public/apps/modele/` to `public/apps/my-app/`. The folder name is the app's id: lowercase letters, digits and dashes.
2. In `app.js`, fill in `manifest` (`id`, `icon`, `name`, `about` and `skill` in French and English, `subject`: `words` or `maths`, `ages`), then write the game in `start(ctx)`. `start` can return a function, which is called when the child leaves the app.
3. Add the app to `public/apps/registry.js`, and its file to the list in `public/sw.js` so it works offline.
4. Add a Playwright test, and check the visual test at 360 px and 1366 px.

The app only talks to `ctx`, the shared contract given by `public/js/recre.js`:

| `ctx` | What it does |
| --- | --- |
| `root` | The element the app draws in |
| `words()` | Up to 10 words for one game, in the child's language: `{ lang, words: [{ id, text, lang, silent, … }] }` |
| `sayWord(word)`, `say(text)` | Reads a word with the guide's recorded voice (browser voice otherwise), or reads an instruction |
| `letters(word)` | The word's letters as the child sees them: capital at the start, silent letters, look-alike letters, the article to show as it is (`fixed`) |
| `tileClass(letter)` | CSS classes for a letter tile, the same as in missions |
| `settings`, `calm` | The child's settings; `calm` is true in calm mode or when the device asks for less motion |
| `t(fr, vars)` | Translates a French text: first the app's own `en` export, then the app's dictionary |
| `progress`, `save(data, { items })` | What the child already did in the app (up to 8,000 characters of JSON), and how to keep it; `items` counts words or sums worked on, shown to the guide |
| `sfx`, `exit()`, `el`, `shuffle` | Short sounds, back to Playtime, small drawing helpers |

Rules checked before merging: no score, stars, lives or timer the child can lose to; one subject per app (words or maths, never both); no network calls and no image or script from another site (the CSP blocks them anyway); texts in French and English; no animation when `ctx.calm` is true; works with a finger on an iPhone. The server only knows app ids, so a new app needs no change in `src/index.js`.

### Contributing

Bug reports, ideas and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first: it lists the project's principles and how to send a change. Report security issues privately, as described in [SECURITY.md](SECURITY.md). Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).

When you change the README, update both languages in this file. Commit messages are written in English. Pull requests are merged with squash, and the squash commit carries the line `Co-authored-by: Anthony <37835668+avdev4j@users.noreply.github.com>`. For the maintainer's own commits, `git config core.hooksPath .githooks` adds it automatically (see [CLAUDE.md](CLAUDE.md), in French).

### License

Cartable Malin is free software under the [GNU AGPL v3](LICENSE) license (AGPL-3.0-only). You can use, modify and share it. If you put a modified version online, you must publish its source code under the same license.

## Français

Application ludique d'aide aux devoirs pour les enfants dys (dyslexie, dysgraphie). Plusieurs outils aident aussi les enfants qui ont des troubles de l'attention (comme le TDAH) : une phrase ou un paragraphe à la fois, la ligne lue surlignée, des séries courtes, le mode calme, l'écoute. Ils facilitent le travail, ce n'est pas un soin.

### Langues

L'app fonctionne en français et en anglais.
- Chaque adulte choisit la langue de l'app sur son appareil, dans Mon compte ou sur l'écran de connexion. Sans choix, l'app suit la langue du navigateur.
- Chaque enfant a sa propre langue, à choisir dans sa fiche.
- Chaque mot a sa langue (français ou anglais), et une mission n'utilise que des mots d'une seule langue, Mission du jour comprise. La voix, les lettres en plus et les mots proposés suivent la langue du mot.
- Environ 240 mots anglais de départ (Reception à Year 2) sont fournis avec chaque compte, en plus des mots français, avec « a » / « an » affichés tout faits. Les mots anglais sont aussi découpés en syllabes.

### Fonctionnement

**QG du guide** (compte e-mail + mot de passe). Le guide est l'adulte qui prépare les missions : parent, orthophoniste, enseignant…
- **Pour bien démarrer** : tant que le guide n'a pas lancé son premier enfant, l'onglet Missions affiche 3 étapes : ajouter un enfant (le prénom suffit ; l'avatar et les réglages se changent ensuite), préparer une mission (choisir ses mots, ou « Essayer avec 6 mots » de CP en un clic), puis la jouer ici ou créer l'accès de l'enfant. Après chaque nouvelle mission, un encadré propose de la jouer tout de suite ou de créer l'accès de l'enfant. Le formulaire de mission replie niveau, mode et options sous « Réglages de la mission », avec un résumé ; le choix de l'enfant n'apparaît que s'il y en a plusieurs.
- **Compte** (⚙️ à côté de l'e-mail) : un **code de secours** est donné à l'inscription ; il permet de choisir un nouveau mot de passe (« Mot de passe oublié ? ») et ne sert qu'une fois. On peut aussi changer son mot de passe, **télécharger ses données** (JSON) et ses enregistrements de voix (ZIP), et **supprimer son compte**. Page [confidentialité](public/confidentialite.html).
- **Enfants** : prénom + avatar (modifiables), réglages rangés en quatre parties : aide à la lecture (police Andika / OpenDyslexic / Lexend, taille des lettres, lettres espacées, lettres qui se ressemblent en couleur, syllabes colorées, sons en blocs, minuscules), écran (fond crème / pastel / blanc / fort contraste, mode calme), sons et voix (consignes lues à voix haute, bruitages), rythme (séries courtes, l'enfant passe lui-même au mot suivant), et **📊 Stats** : nombre de missions, part de mots réussis sans aide (les mots trouvés avec l'ampoule sont comptés à côté) et de calculs réussis, **révisions** (boîtes 1 à 5 et bouton pour jouer, pour les mots et pour les calculs), **semaine par semaine** (un graphique pour les mots, un pour les calculs), **types d'erreurs** (ordre des lettres, lettres miroir b/d/p/q, sons proches f/v t/d…, lettre en moins ou en trop, autres, avec exemples), **réussite par famille de mots**, mots les plus difficiles, ressenti de l'enfant, bouton « Remettre les stats à zéro », et **historique des missions** en lecture seule (pour chaque mot : première réponse avec les erreurs soulignées, nombre d'essais, ampoules utilisées).
- **🔑 Accès enfant** : un code tiré au hasard ou choisi par le guide (6 lettres ou chiffres minimum, unique dans le compte) permet à l'enfant d'ouvrir ses missions sans le compte du guide. Chaque compte a un code de famille : le lien direct de l'enfant porte le code de famille et le code de l'enfant, et s'affiche aussi en QR code que la tablette scanne avec son appareil photo. L'appareil reste connecté et garde le code de famille : pour revenir, l'enfant ne donne que son code. Sans le lien, le code de famille se tape une fois sur l'appareil ; « Nouveau code » ou « Retirer l'accès » déconnecte les appareils.
- **Mots** : plus de 400 mots intégrés dès la création du compte (noms avec leur article : « la girafe »), avec leurs lettres muettes, rangés en familles de mots : niveau (CP, CE1, CE2, CM), son (son oi, son ch…), thème (animaux, école…) et mots outils. On peut créer ses mots, créer ses propres familles (ex. « dictée 12 »), filtrer par famille, et ranger d'un coup tous les mots affichés dans une famille. Toucher une lettre la marque **muette** (grisée pour l'enfant). 🎙 enregistre la voix du guide, c'est elle que l'enfant entend ; « 🎙 Enregistrer ma voix » enchaîne les mots affichés qui n'en ont pas, un par un. Le formulaire de mission signale les mots sans voix enregistrée. Un mot n'existe qu'une fois (majuscules et espaces ignorés ; « où » et « ou » restent deux mots).
- **🏷 Familles de mots** (dans l'onglet « Mots et familles », partie « Mes familles de mots » repliée en haut) : la liste des familles ; ouvrir une famille permet de la renommer, de la supprimer (les mots restent), d'y ajouter ou retirer des mots (recherche, création directe), et de **créer une mission avec ses mots**.
- **🌟 Mission du jour** (boîtes de Leitner) : chaque mot joué va dans une boîte. Réussi du premier coup sans aide, il monte d'une boîte et revient plus tard (1, 2, 4, 8, 16 jours) ; réussi avec de l'aide (ou dans une mission « Le bon mot parmi 3 » ou « Assembler les syllabes »), il reste dans sa boîte ; raté ou passé, il retourne en boîte 1. Les mots à revoir (10 au plus, les plus fragiles d'abord) forment une « Mission du jour » en tête de la liste de l'enfant, chaque jour où il y en a. Les calculs des tables suivent les mêmes boîtes, et ceux à revoir forment une mission à part, « Calculs du jour », jouée comme la dernière mission de tables de l'enfant. Dans la fiche de l'enfant, « ⏩ Passer au lendemain » avance ses révisions d'un jour pour tester.
- **🛡 Superadmin** : le compte dont l'e-mail est dans le secret Cloudflare `SUPERADMIN_EMAIL` voit l'onglet Admin : vue d'ensemble (guides venus dans l'app sur 7 et 30 jours, enfants actifs, missions par type, mots joués et part réussie sur 8 semaines, ressenti), création d'un compte de guide avec un mot de passe provisoire (le guide en choisit un autre à sa première connexion, et reçoit alors son code de secours), liste des guides, fiche d'un guide (ses enfants et ses stats), désactivation et réactivation (rien n'est effacé ; le guide et ses enfants ne peuvent plus se connecter), nouveau code de secours pour un guide bloqué, suppression. Personne ne peut devenir superadmin depuis l'app : l'inscription avec cet e-mail est refusée, donc créez d'abord le compte, puis la variable.
- **🆕 Nouveautés** (lien en haut du QG) : la liste des changements, la plus récente en haut. Un point signale une nouveauté pas encore vue sur l'appareil. À compléter dans `public/js/changelog.js` à chaque mise en ligne.
- **Missions** (modifiables, ⧉ pour dupliquer) : pour un enfant, des mots choisis avec une recherche (auto-complétion, création directe si le mot n'existe pas) et des filtres par famille de mots (« Ajouter les N mots trouvés »), un niveau, l'option « recomposer aussi l'article » et un mode. Une longue mission est découpée en séries d'environ 10 mots, avec un résumé après chaque série.
  Niveaux : *Avec aide* (lettres du mot + ampoule 💡 qui place la lettre suivante), *Normal* (lettres du mot), *Avancé* (lettres en plus, surtout des lettres qu'on confond).
  Modes :
  1. *Correction immédiate* : les lettres fausses s'affichent en rouge, les bonnes restent en place ; l'enfant corrige avant de passer au mot suivant.
  2. *Continu* : l'enfant enchaîne les mots ; le résultat s'affiche à la fin de la série.

- **Activités** (une par mission, jamais mélangées) : 🔤 *Recomposer le mot*, 🧩 *Lettres manquantes* (une partie des lettres est déjà posée, en priorité on fait trouver les lettres muettes), 👀 *Le bon mot parmi 3* (on écoute, on choisit l'orthographe juste parmi des erreurs plausibles : son proche, lettre miroir, lettres inversées, lettre muette oubliée), 🧱 *Assembler les syllabes* (plusieurs mots par écran, chacun avec son 🔊 ; leurs syllabes sont mélangées et l'enfant reforme chaque mot ; le guide choisit 2 à 5 mots au plus par écran, 3 par défaut, et les mots sont répartis au plus juste : 5 mots avec 3 au plus donnent 3 puis 2 ; avec aide, l'ampoule place la syllabe suivante ; en avancé, des syllabes en trop tirées d'erreurs plausibles), ✖️ *Tables de multiplication* (tables choisies, 10, 20 ou 30 calculs, 3 réponses proposées).
- **📖 Lire un texte** (mission à part, rangée sous « Lecture ») : le guide colle un texte, ou prend la page en photo avec « 📷 Scanner une page ». La photo est lue dans le navigateur (Tesseract.js) et ne quitte pas l'appareil. Avant la lecture, l'app efface les ombres, règle le contraste et remet droite une page prise de travers. Les mots peu sûrs (souvent des taches d'ombre) sont retirés, et les retours à la ligne sont gardés : un poème garde ses vers. Le guide relit ensuite le texte. Il choisit la mise en forme : texte en entier, un paragraphe ou une phrase à la fois, police, taille des lettres, espace entre les lignes et entre les mots, syllabes en couleur, b d p q en couleur, sons en blocs, lettres espacées, une ligne sur deux sur fond de couleur. Un aperçu montre le résultat. L'enfant lit page par page (s'il s'arrête en route, il peut reprendre plus tard à la même page), touche un mot pour l'entendre (sa ligne est surlignée), et 🔊 lit la page phrase par phrase. Avec ⚙️, il peut encore changer la police, la taille et les couleurs, pour cette lecture seulement. Pas de score : l'historique garde les mots que l'enfant a voulu entendre, et les lectures ne comptent pas dans la réussite des mots.
- **📚 Parcours en étapes** (une activité de mots) : la même liste de mots travaillée en 2 à 4 étapes, chacune avec son activité et son niveau (par défaut : 👀 le bon mot parmi 3, 🧩 lettres manquantes avec aide, 🔤 recomposer en normal). L'enfant enchaîne les étapes dans la même séance ; entre deux étapes, il continue ou fait une pause, et reprend plus tard à l'étape suivante. Ressenti à la fin du parcours. Le bouton 📚 d'une mission crée un parcours avec ses mots. Seule la dernière étape fait changer les boîtes de révision. La Mission du jour devient un parcours quand des mots sont en boîte 1 ou 2 (bon mot parmi 3 et lettres manquantes pour eux, puis tous les mots à recomposer, 8 mots au plus).
- **📒 Autocollants** : un par jour où l'enfant joue. On récompense la régularité, sans note ni série perdue. L'album est sur l'écran de l'enfant et dans sa fiche. Il reste quand le guide remet les stats à zéro.
- **🛝 La Récré** : des jeux que l'enfant ouvre quand il veut, à part des missions. Chaque jeu est une appli. Toutes les applis sont installées par défaut, et la fiche de l'enfant les liste avec ce qu'il y a fait. Le guide peut désinstaller une appli pour un enfant et la réinstaller plus tard ; ce que l'enfant y a fait pousser est gardé. Les jeux prennent les mots des missions et des révisions de l'enfant (dans sa langue), ou les mots de départ du premier niveau s'il y en a trop peu. Ils ne changent ni les boîtes de révision ni les stats des missions. La fiche « 📖 La Récré : pourquoi et comment », dans la même partie, explique l'objectif, la façon dont les jeux sont construits, les études sur lesquelles ils s'appuient (avec leurs liens) et leurs limites.

**Jeu de l'enfant** (▶ Jouer sur une mission, ou « Je suis un enfant » + code)
- Au tout premier mot à tuiles, une main animée montre le geste (toucher ou glisser une lettre dans une case), une fois par enfant et par appareil ; jamais en mode calme, et sans mouvement si l'appareil demande moins d'animations.
- Sur l'écran de l'enfant, la première mission à faire est mise en avant (« 👉 Commence par celle-ci »). Avant de commencer, 2 ou 3 images montrent ce qu'il va faire (ex. 🔊 J'écoute le mot, 🔤 Je range les lettres, ✔ Je valide).
- **⏭ Passer ce mot** si l'enfant n'y arrive pas : le mot est montré (correction immédiate), compté comme à revoir et marqué « passé » dans l'historique.
- **Sons en blocs** (éteint au départ) : un arc relie les lettres qui font un seul son (« ch », « ou », « eau » en français ; « sh », « ee », « igh » en anglais). Quand la plupart des mots de la mission ont le même tag de son (« son ou », « sound sh »…), ce son a un arc orange plus épais. Au niveau Avec aide de « Recomposer le mot », ces graphèmes deviennent des tuiles d'un seul bloc ; aux autres niveaux, l'arc apparaît une fois le mot trouvé. La découpe suit des règles d'école simples, dans `public/js/graphemes.js`. Si un mot est mal découpé, le guide le corrige dans la liste des mots avec le bouton ⌒ (relier ou séparer deux lettres, ou revenir à la découpe automatique).
- Le bouton **Aa** change pendant la séance la police, la taille des lettres, le fond et les aides (b d p q en couleur, syllabes en couleur, sons en blocs, voir le mot avant, bruitages), rangés comme dans le QG ; les choix sont gardés pour les séances suivantes.
- 🔊 écoute le mot. Aucune note ni étoile : des encouragements animés. Lettres en tuiles à glisser au doigt ou à la souris (ou toucher pour poser dans la première case libre). Première lettre en majuscule, lettres muettes grisées, gros bouton Valider.
- L'article est affiché tout fait (« La » + cases pour « girafe ») : l'enfant recompose le nom (sauf si la mission demande de recomposer l'article).
- Au clavier (ordinateur) : taper une lettre la pose dans la première case libre, Retour arrière l'enlève, Entrée valide.
- Les lettres fausses sont marquées ✗ (bord en pointillés) et les bonnes ✓, pas seulement par la couleur.
- À la fin de chaque série : résumé, puis **Série suivante**, **Corriger les mots ratés** ou **Tout réessayer**. À la fin de la mission, **Terminer** mène au ressenti. Les mots ratés reviennent dans la Mission du jour.
- À la fin de la mission : auto-évaluation en 5 niveaux (très difficile → très facile).

**La Récré** (« 🛝 La Récré » sur l'écran de l'enfant, à côté de « 🎯 Mes missions »)
- Une grille de grosses icônes, une par appli installée. 🔈 lit le nom du jeu et ce qu'on y fait.
- 🌷 *Le Jardin des mots* (sur le modèle de « Recomposer le mot ») : l'enfant écoute un mot et plante ses graines-lettres dans le sillon, dans l'ordre. Mot juste : une fleur pousse avec le mot écrit dessous. Les graines mal placées reviennent dans le sachet, les bonnes restent plantées. « 💡 Une graine » plante la bonne lettre suivante, « ⏭ Passer ce mot » montre le mot. Une partie compte 10 mots. Le jardin garde ses 60 dernières fleurs d'une partie à l'autre. Pas de score ni de chrono.
- 🚗 *La Route des lettres* (mots) et 🏎️ *La Route des calculs* (calcul) : une course en 3D (WebGL), vue de derrière la voiture, sur une route avec des virages et des côtes. Sur un appareil sans WebGL, la route est dessinée en 2D. L'enfant pilote en continu (flèches du clavier, doigt, boutons ◀ ▶, ou en penchant le téléphone). Des portiques portent les réponses, et la voiture doit passer sous le bon : la lettre suivante du mot entendu, ou le résultat du calcul. La voiture ralentit toute seule avant chaque portique pour laisser le temps de lire. Les plots et les flaques la ralentissent, sans jamais l'abîmer. Un bon portique donne un petit turbo. Le paysage change tous les 3 mots (forêt, plage, montagne, nuit). À la fin d'une partie, la voiture arrive quelque part et l'enfant garde une carte postale de l'endroit (les 30 dernières).
- 🚀 *La Fusée des mots* (mots) et 🛸 *La Fusée des calculs* (calcul) : un jeu de tir dessiné dans un canvas. La fusée se déplace librement et tire (Espace, 🔥, ou un toucher sur l'écran). Des rochers portant les réponses descendent puis flottent devant la fusée jusqu'à ce que l'enfant touche le bon : le mot entendu (les autres rochers portent d'autres mots de sa liste, jamais un mot mal écrit) ou le résultat du calcul. Le bon rocher éclate et devient une planète dans la galaxie de l'enfant (les 60 dernières). Des Bloups, de petites créatures rondes, passent en vagues : un tir les fait partir en étincelles, et ils ne font jamais de mal. L'espace change de secteur toutes les 4 questions, et la dernière question d'un secteur sort d'un gros rocher endormi.
- 🧩 *Le Puzzle des mots* (mots) et 🖼️ *Le Puzzle des calculs* (calcul) : un puzzle dessiné dans un canvas. Une image est découpée en vraies pièces de puzzle, et chaque case du cadre attend une pièce. Dans le puzzle des mots, chaque rangée est un mot : l'enfant l'écoute et pose ses lettres dans l'ordre (majuscule au début, lettres muettes grisées, couleurs b/d/p/q). Dans le puzzle des calculs, chaque case porte un calcul et chaque pièce un résultat ; toucher un calcul le fait lire à voix haute. L'enfant glisse une pièce, ou la touche puis touche sa case. Bien placée, la pièce s'emboîte et montre sa part de l'image ; ailleurs, elle revient dans le bac. Les pièces du bac ont toutes la même forme : seule la lettre ou le nombre dit où elles vont. « 💡 Une pièce » pose une pièce, et « ⏭ Passer ce mot » remplit la rangée et lit le mot. Un puzzle compte 5 mots ou 9 calculs au plus, tous avec des résultats différents. Les images (la mer, le château, la forêt, l'espace, la montagne, les montgolfières, sous la mer, la ferme) sont dessinées par le code, et chaque image finie rejoint l'album de l'enfant (les 30 dernières). Ni score, ni vie, ni chrono.
- Dans les quatre jeux de la route et de la fusée, on ne perd jamais : une mauvaise réponse se grise et la même question revient. Ni score, ni vie, ni chrono. Les réponses sont écrites dans la police de l'enfant, avec les couleurs b/d/p/q et les lettres muettes grisées, et la voix lit le mot. L'enfant peut faire une pause et choisir sa vitesse (🐢 Tranquille, 🐇 Normal, 🚀 Rapide). Le mode calme ralentit tout et coupe les secousses et les étincelles. Les jeux de calcul demandent d'abord additions, soustractions (jusqu'à 20) ou une table de multiplication. Pour le clavier et les lecteurs d'écran, les réponses sont aussi des boutons, qu'on atteint avec Tab.

Voix utilisée : l'enregistrement du guide, sinon une voix serveur si `GOOGLE_TTS_API_KEY` est configuré, sinon la synthèse vocale du navigateur.

**📴 Sans internet** (côté enfant)
- Chaque fois que l'écran de l'enfant s'ouvre avec internet, l'appareil garde ses missions (chaque étape d'un parcours), la mission du jour, La Récré avec 50 mots pour ses jeux, les enregistrements du guide et les polices.
- Sans réseau, l'enfant joue à ces missions et à La Récré comme d'habitude, avec un bandeau calme « 📴 Pas d'internet ». Les résultats, le ressenti, les réglages et les sauvegardes de La Récré attendent sur l'appareil et partent au retour d'internet, datés du moment où l'enfant a joué (30 jours en arrière au plus). Chaque envoi porte un identifiant : renvoyé après une coupure, il n'est compté qu'une fois.
- Une mission nouvelle ou modifiée demande internet, comme la toute première connexion sur un appareil et tout le QG.
- Dans l'historique du guide, une partie jouée hors connexion porte « 📴 Sans internet ». La page de l'enfant dit quand son appareil a pris ses missions pour la dernière fois. « Sortir » prévient l'enfant si des parties attendent encore d'être envoyées.
- Sur iPhone et iPad, ajouter l'app à l'écran d'accueil : sinon Safari peut effacer les données d'un site après 7 jours sans ouverture.

### Assistant IA (serveur MCP)

Un assistant IA (Claude, ou n'importe quel client MCP) peut travailler sur le compte d'un guide : préparer des missions, gérer les mots, les tags et les enfants, et lire les stats et l'historique d'un enfant pour résumer ses progrès. Il n'y a aucun outil d'administration : le superadmin gère les autres comptes dans l'app seulement.

- Dans Mon compte, « 🤖 Assistant IA » crée un jeton d'accès (le mot de passe est redemandé). Le jeton n'est montré qu'une fois ; la liste dit quand chaque jeton a servi pour la dernière fois, et chacun se retire.
- Adresse du serveur : `https://<ton-site>/api/mcp` (transport Streamable HTTP), avec l'en-tête `Authorization: Bearer <jeton>`.
- Claude Code : `claude mcp add --transport http cartable-malin https://<ton-site>/api/mcp --header "Authorization: Bearer <jeton>"`.
- claude.ai (connecteur personnalisé) et les autres clients qui gèrent OAuth : ajouter `https://<ton-site>/api/mcp` comme adresse du serveur et se connecter. L'app ouvre « Autoriser un assistant IA » : le guide se connecte, puis accepte (le mot de passe est redemandé) ou refuse. La page montre vers où repart le navigateur ; le nom donné par l'assistant n'est pas vérifié. L'accès apparaît ensuite dans Mon compte, où il se retire.
- Outils : `get_account`, `list_children`, `create_child`, `update_child`, `delete_child`, `set_child_access`, `get_child_progress`, `get_child_history`, `reset_child_stats`, `list_words`, `list_tags`, `add_words`, `update_word`, `tag_words`, `delete_word`, `list_missions`, `get_mission`, `create_mission`, `update_mission`, `delete_mission`.
- `create_mission` prend les mots par identifiant, par texte (les mots absents sont ajoutés au compte) ou par tag. Un enfant peut être désigné par son prénom.
- Chaque outil passe par l'API de l'app, avec les mêmes vérifications et les mêmes limites. Le jeton n'atteint jamais les réglages du compte (mot de passe, code de secours, passkeys, jetons, suppression) ni les voix enregistrées.
- Un compte désactivé perd son accès. Une récupération par code de secours retire tous les jetons du compte.

### Technique

- `public/` : interface (HTML, CSS, modules JS sans dépendance). Dans `public/js/`, `game/` a un fichier par activité et `dashboard/` un fichier par onglet. Un nouveau fichier s'ajoute à la liste `modulepreload` de `index.html` et à la liste `SHELL` de `sw.js`.
- `src/mcp.js` : serveur MCP (JSON-RPC, sans état), versions du protocole 2025-03-26 à 2026-07-28.
- OAuth 2.1 pour le serveur MCP, dans `src/oauth.js` : découverte (`/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`), inscription des clients (RFC 7591, clients publics seulement), code d'autorisation avec PKCE S256, jeton d'accès d'une heure et jeton de renouvellement de 60 jours, remplacé à chaque renouvellement ; si un jeton de renouvellement déjà remplacé revient, l'accès est retiré. Un code ne sert qu'une fois et expire au bout de 10 minutes. Les clients inscrits depuis plus de 30 jours qu'aucun guide n'a autorisés sont effacés. Changer le mot de passe retire tous les jetons et accès OAuth.
- `src/` : Worker Cloudflare, un fichier par sujet (`router.js` liste les routes de l'API, puis `words.js`, `missions.js`, `results.js`, `kid.js`, `auth.js`…), API JSON `/api/*`, base **D1** (binding `DB`), schéma créé automatiquement. Mots de passe hachés (PBKDF2), mission par cookie HttpOnly.
- La base D1 est créée automatiquement au premier déploiement (provisionnement automatique de Wrangler).
- Passkeys (WebAuthn, `@simplewebauthn/server`) : le guide en ajoute dans Mon compte (le mot de passe est redemandé), puis se connecte avec « 🔑 Se connecter avec une passkey », sans e-mail ni mot de passe. La vérification est obligatoire (empreinte, visage ou code PIN).
- Sécurité : essais de connexion limités (guide, code enfant, code de secours ; 429 au-delà). Un appareil déjà connecté au compte (cookie gardé un an) n'est pas bloqué par la limite par e-mail, seulement par celle par adresse IP. Aussi : en-têtes de sécurité (`public/_headers` pour l'app, CSP stricte), l'API n'accepte que du JSON.
- Application installable (PWA) : `manifest.webmanifest`, `sw.js` (réseau d'abord, copie locale hors ligne ; polices et voix depuis la copie locale), icônes dans `public/icons/`.
- Hors connexion : `public/js/offline.js` garde le paquet de l'enfant (`GET /api/kid/offline`) dans IndexedDB et met en file ce que l'enfant envoie (`send_id` contre les doublons, `played_ago` pour la date, table `kid_sends` côté serveur).
- Lecture de photos : Tesseract.js 7 (Apache-2.0) est servi par l'app elle-même depuis `public/vendor/tesseract-7.0.0/` (moteur et données des langues française et anglaise, voir le README du dossier). Il n'est chargé que lorsque le guide scanne une page. Seul `/vendor/*` a le droit de lancer du WebAssembly (`'wasm-unsafe-eval'` dans sa propre CSP), et le service worker ne garde pas ces fichiers.
- Schéma versionné (table `meta`, `schema_version`) : les migrations ne tournent qu'une fois. Journaux structurés (Workers Logs, gratuits) pour les erreurs et migrations.
- Les enregistrements de voix restent dans D1 : R2 demanderait d'activer la facturation Cloudflare.
- Quotas gratuits Cloudflare (D1 : 5 millions de lignes lues et 100 000 écrites par jour) : chaque requête passe par un index, sans parcourir les données des autres guides. `bench/` mesure les lignes lues et écrites par appel (`npx wrangler dev -c bench/wrangler.jsonc --port 8799 --persist-to bench/state`, puis `node bench/run.mjs 20`).
- Tests de bout en bout Playwright dans `tests/` (`npm test`), lancés par GitHub Actions à chaque push, dans Chromium et dans WebKit, le moteur de Safari (`npx playwright install webkit`, puis `npm run test:safari`). Le son et la 3D restent à vérifier sur un vrai iPhone.
- Contrôle visuel (`tests/visuel.spec.mjs`) : les pages principales sont ouvertes sur téléphone (360 px) et sur ordinateur (1366 px). Le test échoue si deux blocs se chevauchent ou se collent, si un bouton ou un texte déborde, si la page est plus large que l'écran, ou si « null » s'affiche. Les captures de chaque page sont dans l'artefact `captures-ecran` de chaque passage GitHub Actions.

```bash
npm install
npm run dev     # http://localhost:8787 (base D1 locale)
npx playwright install chromium && npm test   # tests (Worker local sur le port 8788, base vide)
npm run deploy
```

Déploiement automatique : chaque push sur `main` est déployé par Cloudflare (Workers Builds).

### Créer une appli pour La Récré

Une appli de La Récré est un dossier de `public/apps/`. On part de l'appli modèle, `public/apps/modele/`, qui n'est pas dans le catalogue. Le code partagé par plusieurs applis est dans `public/apps/commun/`, qui n'est pas une appli : les quatre jeux de la route et de la fusée y prennent leur moteur de jeu en canvas (`moteur.js` : boucle, commandes, pause, vitesse, étincelles), les deux jeux eux-mêmes (`course.js`, `fusee.js`), la vue 3D de la route (`course3d.js`, avec la partie de three.js dont elle a besoin dans `vendor/`, MIT, chargée seulement à l'ouverture d'un jeu de la route) et les questions de mots et de calcul (`sources.js`). Les deux puzzles utilisent `puzzle.js` (découpe, glisser-déposer, bac, album) et les images dessinées dans `images.js`.

1. Copier `public/apps/modele/` vers `public/apps/mon-appli/`. Le nom du dossier est l'identifiant de l'appli : minuscules, chiffres et tirets.
2. Dans `app.js`, remplir `manifest` (`id`, `icon`, `name`, `about` et `skill` en français et en anglais, `subject` : `words` ou `maths`, `ages`), puis écrire le jeu dans `start(ctx)`. `start` peut renvoyer une fonction, appelée quand l'enfant quitte l'appli.
3. Ajouter l'appli dans `public/apps/registry.js`, et son fichier dans la liste de `public/sw.js` pour qu'elle marche hors ligne.
4. Ajouter un test Playwright et vérifier le contrôle visuel à 360 px et 1366 px.

L'appli ne parle qu'à `ctx`, le contrat commun fourni par `public/js/recre.js` :

| `ctx` | Ce qu'il fait |
| --- | --- |
| `root` | L'élément où l'appli dessine |
| `words()` | 10 mots au plus pour une partie, dans la langue de l'enfant : `{ lang, words: [{ id, text, lang, silent, … }] }` |
| `sayWord(word)`, `say(text)` | Lit un mot avec la voix enregistrée par le guide (sinon la voix du navigateur), ou lit une consigne |
| `letters(word)` | Les lettres du mot comme l'enfant les voit : majuscule au début, lettres muettes, lettres qui se ressemblent, article à afficher tout fait (`fixed`) |
| `tileClass(letter)` | Les classes CSS d'une tuile de lettre, les mêmes que dans les missions |
| `settings`, `calm` | Les réglages de l'enfant ; `calm` est vrai en mode calme ou si l'appareil demande moins d'animations |
| `t(fr, vars)` | Traduit un texte écrit en français : d'abord l'export `en` de l'appli, puis le dictionnaire de l'app |
| `progress`, `save(data, { items })` | Ce que l'enfant a déjà fait dans l'appli (8 000 caractères de JSON au plus), et de quoi le garder ; `items` compte les mots ou calculs travaillés, montrés au guide |
| `sfx`, `exit()`, `el`, `shuffle` | Petits sons, retour à La Récré, petits outils pour dessiner |

Règles vérifiées avant la fusion : pas de score, d'étoiles, de vies ni de chrono qui fait perdre ; une seule matière par appli (des mots ou des calculs, jamais les deux) ; pas d'appel réseau ni d'image ou de script d'un autre site (la CSP les bloque de toute façon) ; textes en français et en anglais ; pas d'animation quand `ctx.calm` est vrai ; utilisable au doigt sur iPhone. Le serveur ne connaît que les identifiants des applis : une nouvelle appli ne demande aucun changement dans `src/index.js`.

### Contribuer

Signalements de bugs, idées et pull requests sont bienvenus. Lisez d'abord [CONTRIBUTING.md](CONTRIBUTING.md) : il donne les principes du projet et la marche à suivre pour proposer un changement. Les problèmes de sécurité se signalent en privé, comme expliqué dans [SECURITY.md](SECURITY.md). Chaque participant respecte le [code de conduite](CODE_OF_CONDUCT.md).

Si vous modifiez le README, mettez à jour les deux langues dans ce fichier. Les messages de commit sont écrits en anglais. Les pull requests sont fusionnées en squash, et le commit de squash porte la ligne `Co-authored-by: Anthony <37835668+avdev4j@users.noreply.github.com>`. Pour les commits du mainteneur, `git config core.hooksPath .githooks` l'ajoute automatiquement (voir [CLAUDE.md](CLAUDE.md)).

### Licence

Cartable Malin est un logiciel libre sous licence [GNU AGPL v3](LICENSE) (AGPL-3.0-only). Vous pouvez l'utiliser, le modifier et le partager. Si vous mettez en ligne une version modifiée, vous devez publier son code sous la même licence.
