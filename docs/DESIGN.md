# Design

How the app looks and behaves. The prototype in `web/` is built from this. To see every component in both themes,
run `cd web && pnpm gallery`.

**Who it is for:** people who prepare aluminium trade figures for presentations, on a computer, with Excel next to it.
So figures come first, tables look like the sheets they replace, and colour is used sparingly.

## Tokens

All values are in `web/src/design/tokens.css`, for the light and the dark theme. Components use only the names, never a
colour of their own. The first visit follows the computer's setting, after that the choice in the header.

| Name | Light | Dark | For |
|---|---|---|---|
| `page` | `#f2f5f6` | `#0f1316` | behind everything |
| `surface` | `#ffffff` | `#171c20` | tables, panels, navigation |
| `sunken` | `#e6ebed` | `#232a2f` | table headers, hover |
| `ink`, `muted` | `#141a1e`, `#515d66` | `#e9edef`, `#a3afb7` | text, secondary text |
| `line`, `control` | `#d3dade`, `#7b8891` | `#2d363c`, `#74828c` | separators, borders of fields |
| `accent` | `#0b5f6b` | `#6cc8d3` | the main button, links, the chosen option, focus |
| `good`, `warn`, `danger` | `#1b683a`, `#774b00`, `#ac231b` | `#7bd49b`, `#f3c463`, `#f59a92` | messages, always with an icon and words |

- **Spacing:** steps of 4 px. Table rows are 34 px high.
- **Radius:** 5 px, and 3 px for small parts. **Shadows** only on what floats: dialogs, lists, messages.
- **Your organisation's branding:** change `accent`, `accent-hover`, `on-accent` and `accent-soft` in both themes, and the name
  at the top of `Shell.tsx`. The tests then check the contrast.

## Typography

One typeface, **Archivo** (open licence, served by the app itself). Headings use its wider form.

| Use | Size |
|---|---|
| Home title | 30 px |
| Page title | 22 px |
| Block title | 17 px |
| Text and tables | 14 px |
| Notes, labels | 12 to 13 px |

All digits have the same width, so columns of figures line up.

## Numbers

As in `docs/ANALYSIS_SPEC.md`: thousands separator, no decimals, percentages with 1 decimal. `–` means no trade, `0` less than
half a unit. Figures are right-aligned.

**Changes have no red or green.** Fewer imports are not good or bad in themselves.

## Charts

- **Periods** are one blue that gets stronger towards today: the full year, a year earlier, now. A period has the same colour in
  every report.
- **Partners** have fixed colours, in the order of the table: blue, orange, aqua, yellow, magenta, green, violet. An eighth
  is never added: the rest is grey.
- Both sets were tested for colour blindness in both themes. Some light colours have little contrast with white, so a table with
  the same figures is always next to the chart.
- One axis per chart, thin grid lines, a legend at the top left, and the figures on hover.
- Reports by month show the chart first, the others the table first.

## Layout

- Navigation on the left. The header always shows the latest month and the space used by the workspace.
- A report: title and actions, one row of settings, where the figures come from, the blocks, the notes.
- Each block has its table, its chart, and its key findings next to them, or below them on screens narrower than 1440 px.
  Selecting a sentence marks its cells.
- Data explorer always says above the results which query they answer, and when the settings have changed since.
- The settings are in the address, so a report can be shared as a link.
- Made for screens of 1280 px and wider. Smaller screens scroll wide tables sideways.

## States

| State | What people see |
|---|---|
| First visit | A guide: what the sections are for, and that work stays in this browser |
| Loading | Grey rows, and what is loading |
| Nothing found | Why, and what to try |
| Error | What went wrong, what still works, and "Try again" |
| Offline | A notice: what you viewed before still opens |
| Another browser | A notice: use Chrome or Edge to save your workspace |
| Before deleting or replacing | A question that names what is lost. The button says what it does: "Delete preset" |

## Words

- Short sentences, everyday words, sentence case.
- A button says what happens: "Export to Excel", "Extract from Eurostat".
- "Shared base" is the stored copy. "My pull" is what someone extracted themselves.

## Accessibility

- Everything works with the keyboard, with a visible outline.
- No information depends on colour alone.
- The automatic check (`axe`) finds no serious or critical problem on any screen, state or component, in both themes. It runs in CI.
