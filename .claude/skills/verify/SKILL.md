---
name: verify
description: Check a Cartable Malin change end to end, with the right tests, the screenshots and what still has to be tried on a real iPhone. Use after any change to public/, src/, tests/ or bench/, before saying it is done or opening a pull request.
---

# Checking a change

## 1. Set up

```bash
npm ci
npx playwright install chromium   # not needed if a Chromium is already installed
```

Playwright starts two local Workers by itself (the app and the measuring bench), each with an empty D1 database. No Cloudflare account or `npm run dev` needed.

If Playwright can't find its browser, `PW_CHROMIUM=/path/to/chrome` gives it another one. To run two sets of tests at once, give each its own port: `PW_PORT=8790`.

## 2. Run the tests for the change

One file: `npx playwright test --project=chromium tests/mission.spec.mjs`. One test: add `-g "part of the title"`.

| What changes | Tests to run (`tests/….spec.mjs`) |
| --- | --- |
| Layout, `public/style.css`, new or changed screen | `visuel`, `accessibilite`, `confort`, plus the tests of that screen |
| Displayed text, translation | `langue`, plus the tests of that screen |
| Build the word, missing letters, right word out of 3 | `mission`, `activites`, `apprendre`, `confort` |
| Write the word | `ecrire` |
| Syllables, sound blocks | `syllabes`, `sons-en-blocs` |
| Sentences, homophones | `phrases` |
| Sums and times tables | `calculs`, `activites`, `corrections` |
| Text to read, photo | `lecture`, `voix-lecture` |
| Recorded voices | `voix-lecture`, `confort`, `place`, `securite`, `securite-acces` |
| Getting started, child home and access, end of a set | `parcours`, `mission`, `confort` |
| Step-by-step path, today's mission | `parcours-etapes`, `date-mission`, `apprendre` |
| Mission form, drafts, several children | `mission`, `assistants`, `brouillons`, `plusieurs-enfants` |
| Starter words, Words tab | `catalogue`, `mots-anglais`, `parcours` |
| Stats, history, reviews | `apprendre`, `corrections` |
| Playtime | `recre`, `recre-arcade`, `recre-puzzle` |
| Offline, `public/sw.js`, JS file added or removed | `hors-connexion`, `performance`, `corrections` |
| Sign-in, codes, account, API route | `securite`, `securite-acces`, `passkey`, `admin` |
| AI assistant (`src/mcp.js`, `src/oauth.js`) | `mcp`, `mcp-oauth` |
| SQL query, index, `src/schema.js`, `bench/` | `quotas`, `performance`, `hors-connexion` |

When a change touches several rows, run the whole `npm test`. After a failure, only re-run the tests that failed. Never disable a test or raise a target to make it pass.

CI runs everything again in Chromium and in WebKit, Safari's engine, on every pull request. To run WebKit locally: `npx playwright install webkit`, then `npm run test:safari`.

## 3. Look at the screenshots

For any visible change, run `visuel` and open the images in `captures/` that show the changed screen, on a phone (360 px) and on a computer (1366 px). The test spots blocks that overlap or overflow. It can't tell whether a child will understand the screen: check that by eye, with `docs/DESIGN.md`.

If the changed screen is not in `visuel.spec.mjs`, add it. Also look at the screen with the OpenDyslexic font, the A++ size and the high-contrast background.

## 4. Say what is left to try

The tests don't cover everything. Ask for a try on a real iPhone when the change touches:

- sound: listening to a word, a recorded voice, the device's voice, recording with the microphone;
- the 3D of the road games;
- installing the app on the Home Screen;
- taking a photo of a text.

## 5. Report

Say which tests ran and their result, which screenshots you looked at, and what is left to try by hand. Also say when a test fails or did not run.
