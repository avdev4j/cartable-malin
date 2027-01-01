# Contributing to Cartable Malin

Thanks for your interest. Cartable Malin helps children with dyslexia, dysgraphia, attention difficulties or other specific needs, and beginning readers, with their homework. Ideas from parents, teachers, speech therapists and developers are all welcome.

## Ways to help

- **Report a bug**: open an issue with the "Bug" template. Say which device and browser you used (iPhone, Android, computer).
- **Suggest an idea**: open an issue with the "Idea" template. Describe the child's need first, then the solution you have in mind.
- **Send code**: for anything bigger than a small fix, open an issue first so we can agree on the approach before you spend time on it.
- **Security issue**: don't open a public issue. Follow [SECURITY.md](SECURITY.md).

## Principles to keep

These come from the project's vision. A pull request that goes against them will be declined, however well it is written.

- **Free to run.** No paid service and nothing that needs billing turned on (Cloudflare free plan only).
- **No scoring for children.** No stars, points, rankings or penalties on the child side.
- **One kind of exercise per mission.** Words and maths are never mixed in the same mission.
- **Neutral wording for adults.** The adult account can be a parent, a health professional or a teacher. The app says "guide" or "adult", never "parent".
- **Readable for dys children.** Keep reading comfort settings working (font, size, background, b/d/p/q colours, syllables) and test on a phone. Listening must work on iPhone.
- **Child privacy.** No tracking, no third-party fonts or scripts, no data sent outside the app.

## Setting up

```bash
npm install
npm run dev     # http://localhost:8787 (local D1 database)
npx playwright install chromium && npm test
```

No Cloudflare account is needed to run the app locally.

## Pull requests

1. Fork the repository and create a branch from `main`.
2. Keep each pull request focused on one change.
3. Add or update Playwright tests in `tests/` when behaviour changes. `npm test` must pass; GitHub Actions runs it on every pull request.
4. What people read on the site is in French and in English. App texts are written in French in the code, with their English version in `public/js/i18n-en.js`. The public documentation (`public/docs/`) and the privacy page hold both languages.
   A new game for Playtime is an app in `public/apps/`: see "Making an app for Playtime" in the README.
5. Update the documentation in the same pull request as the code: README, `docs/`, public documentation (`public/docs/`), privacy page.
6. Write commit messages, the rest of the documentation, code comments and file names in English.

Pull requests are merged with squash. The maintainer adds the line `Co-authored-by: Anthony <37835668+avdev4j@users.noreply.github.com>` to the squash commit, so you don't need to add it to your own commits.

## License

Cartable Malin is under the [GNU AGPL v3](LICENSE) (AGPL-3.0-only). By sending a contribution, you agree that it is published under the same license.

## Code of conduct

Everyone taking part agrees to follow the [code of conduct](CODE_OF_CONDUCT.md).
