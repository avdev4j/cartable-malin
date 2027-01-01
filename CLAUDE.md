# Working on this repository

## Language

Everything in the repository is written in English: documentation, Markdown files, commit messages, pull requests, file names, code comments and test titles.

The exceptions are what people read on the site, always in French and in English:

- the app: texts are written in French in the code, with their English version in `public/js/i18n-en.js`, and the word lists exist in both languages;
- the public documentation: `public/docs/fr.html` and `public/docs/en.html`;
- the privacy page: `public/privacy.html` holds both languages.

Some names stay in French because they are stored in the database or already used in links: the Playtime app folders (`course-mots`, `jardin`…), which are the apps' ids, and page addresses such as `#/enfant`. Don't rename them.

## Where information lives

Each piece of information has one home. Anywhere else, link to it.

| Topic | File |
| --- | --- |
| What the app does and how it is built | `README.md` |
| Vision, product principles, how to contribute | `CONTRIBUTING.md` |
| Visual rules and tone of the texts | `docs/DESIGN.md` |
| Data protection, access | `docs/SECURITY.md` |
| How to use the app, for guides (French and English, with screenshots) | `public/docs/`, online at [/docs/](https://cartable-malin.anth-viard.workers.dev/docs/) |
| What the app tells families about their data | `public/privacy.html` |
| Which tests to run for a change | `.claude/skills/verify/SKILL.md` |
| How to rewrite texts that sound AI-made | `.claude/skills/humanizer/SKILL.md` (an unmodified copy of [blader/humanizer](https://github.com/blader/humanizer) 4.0.0, MIT; keep its `LICENSE` file next to it) |
| Working and commit rules | this file |

The repository is public: no personal information about Anthony, their family or the users, in files, commits or pull requests.

## Before changing anything

The product principles are in [CONTRIBUTING.md](CONTRIBUTING.md) ("Principles to keep"): free to run, no scoring for children, one kind of exercise per mission, never "parent" for the adult, readable for dys children, no tracking. A change that goes against one of them needs Anthony's agreement first.

- Screen, style or displayed text: read [docs/DESIGN.md](docs/DESIGN.md).
- Account, access, stored data, API route or outside service: read [docs/SECURITY.md](docs/SECURITY.md).

## What goes along with a change

- **App text**: write it in French in the code and add its English version to `public/js/i18n-en.js`. Run the [humanizer skill](.claude/skills/humanizer/SKILL.md) on the texts you changed.
- **New file in `public/js/`**: add it to the `modulepreload` list in `public/index.html` and to the `SHELL` list in `public/sw.js`. A Playtime app follows "Making an app for Playtime" in the README.
- **D1 schema**: add a migration at the end of `src/schema.js` and raise `SCHEMA_VERSION`. Never edit a migration that is already online.
- **Change that guides or children can see**: add an entry in French and English to `public/js/changelog.js`.
- **Public documentation**: a new feature, or a change to one it describes, is added in the same pull request to both `public/docs/fr.html` and `public/docs/en.html`, which keep the same sections. If a screen shown there changed, retake the screenshots with `scripts/docs-screenshots.mjs` (made-up data only). Run the humanizer skill on these texts too.
- **Repository documentation**: update it in the same pull request as the code. Look in the files of the table above for anything the change makes wrong, and fix it. If there is nothing to change, say so in the pull request.
- **Behaviour**: add or adapt a test in `tests/`.

## Checking and reviewing

1. Follow the `verify` skill (`.claude/skills/verify/SKILL.md`): it says which tests to run for each change and what to look at.
2. Before merging a pull request that changes code, run `/code-review medium` in the session, then fix the confirmed problems or explain in the pull request why they stay. This review counts towards Claude usage. Don't set up an automatic review in CI: it needs a paid plan or a paid API key.
3. Merge a pull request only with Anthony's agreement.

## Commits

Every commit must carry this trailer, including the squash commits created when a pull request is merged:

```
Co-authored-by: Anthony <37835668+avdev4j@users.noreply.github.com>
```

- When squash merging a pull request, add the line at the end of the squash commit message.
- The `.githooks/commit-msg` hook adds it to local commits. To turn it on: `git config core.hooksPath .githooks`.
- The `.gitmessage` template has it too: `git config commit.template .gitmessage`.
