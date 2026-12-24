# Visual rules

These rules apply to everything the app displays. They describe what `public/style.css` already does and what a new screen must respect. The product principles are in [CONTRIBUTING.md](../CONTRIBUTING.md).

## Who we design for

The child may read slowly, mix up letters, tire quickly or lose track. They often play on a phone, with a finger. When two solutions are equally good, keep the one that needs less reading.

## A child's screen

- **One thing to do at a time.** The exercise fills the screen. The settings are behind ⚙️.
- **The main button shows without scrolling**, including on a small phone or a phone held sideways. The check button is big and green (`.btn-validate`).
- **Short instructions** that can be listened to. A new fixed instruction joins the phrases the guide can record (`PHRASE_BASE_KEYS` in `src/audio.js`, text in `public/js/say.js`).
- **The child can skip** a word or a sum, and pause the mission.
- **No score**: no stars, points, lives, ranking or timer that makes the child lose. The sticker album keeps the days played, not the successes.
- **A mistake is fixed without blame.** Show where to look, then let the child try again.

## Letters and words

- Practice words use `--font-letters`, never a font set in a separate rule. The child picks Andika, Lexend or OpenDyslexic.
- The first letter is a capital, unless the "lowercase" setting is on.
- Silent letters are greyed out, with stripes and a dashed border, so they can be told apart without colour.
- b, d, p, q, m and n each have their own colour when the aid is on: blue, red, green, orange, purple, teal. These colours stay the same on every screen.
- A word is never split at the end of a line or cut off.
- A Playtime app takes its letters and their classes from `ctx.letters()` and `ctx.tileClass()`, so that it follows the same settings.

## The child's settings

A new screen must work with each of these settings. Check them one by one:

| Setting | Class on `body` | What to check |
| --- | --- | --- |
| Font | `font-andika`, `font-lexend`, `font-opendyslexic` | OpenDyslexic is wider: nothing overflows |
| Size A, A+, A++ | `size-…` | Text sizes go through `--ui-scale` and `--ui-fit` |
| Background | `theme-cream`, `theme-pastel`, `theme-white`, `theme-contrast` | Text uses `--ink`, which is black in high contrast |
| b/d/p/q, syllables, sound blocks | `mirror-on`, `syll-on`, `gph-on` | The aids add up without hiding each other |
| Spaced letters | `spacing-on` | Long words fit on the screen |
| Calm mode | `calm` | No confetti, animation or error sound |

The app also follows the device setting that reduces motion (`prefers-reduced-motion`).

## Colours and buttons

- Colours come from the `:root` variables in `public/style.css`. Add one only when none of them fits.
- Colour never carries information on its own: add a shape, a border, a word or an icon. A wrong letter, for example, also has a thicker dashed border.
- Contrast meets WCAG 2.2 AA. `tests/accessibility.spec.mjs` checks it with axe.
- A standalone button that people tap is at least 44 px on each side.
- Buttons have a name a screen reader can say, and the whole exercise also works with a keyboard.

## Layout

- Design for a 360 px width first, then check at 1366 px.
- Nothing overlaps, touches or sticks out of the screen. `tests/visual.spec.mjs` checks this and keeps a screenshot of each page.
- Fonts, images and scripts are served by the app. Nothing comes from another site.

## Texts

- In French, the app says "tu", with short sentences and everyday words.
- The adult is "le guide" or "l'adulte" ("the guide" or "the adult"). They can be a parent, a health professional or a teacher.
- Every text exists in French and in English.
- An error message says what is happening and what to do next.
