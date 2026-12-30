# Design

How the app looks and behaves. The app in `web/` is built from this. To see every component in both themes,
run `cd web && pnpm gallery`.

**Who it is for:** people who prepare aluminium trade figures for presentations, on a computer, with Excel next to it.
So figures come first, tables look like the sheets they replace, and colour is used sparingly.

## Tokens

All values are in `web/src/design/tokens.css`, for the light and the dark theme. Components use only the names, never a
colour of their own. The first visit follows the computer's setting, after that the choice in the header.

| Name | Light | Dark | For |
|---|---|---|---|
| `page` | `#f4f5f6` | `#071829` | behind everything |
| `surface` | `#ffffff` | `#0c2238` | tables, charts, panels |
| `head` | `#eae8f4` | `#1d2f52` | table headers |
| `sunken` | `#e7e9e9` | `#1a344f` | hover, neutral badges |
| `ink`, `muted` | `#00264c`, `#4a5d70` | `#e8edf2`, `#a9b8c7` | text, secondary text |
| `line`, `control` | `#d0d4d4`, `#7b8686` | `#213c57`, `#6f8499` | separators, borders of fields |
| `accent` | `#5c529e` | `#b5aeea` | the main button, links, the chosen option, focus |
| `mark` | `#fff3a0` | `#54490a` | the cells that a finding quotes, like a highlighter |
| `nav` | `#00264c` | `#001c39` | the navigation, dark in both themes |
| `good`, `warn`, `danger` | `#1b683a`, `#6b4e00`, `#ac231b` | `#7bd49b`, `#f3c463`, `#f59a92` | messages, always with an icon and words |

### The organisation's colours

Jonbesh gave these on 2026-12-28. They are the `brand-` tokens, exactly as given.

| Colour | Value | Where |
|---|---|---|
| Lavender | `#5c529e` | main buttons, links, the current section and tab |
| Dark grey | `#00264c` | text, navigation. The sheet's sample circle is brownish grey, but its hex and RGB values are this navy |
| Fuchsia | `#e5008e` | the 12-month average, the third partner in charts, reports and tiles |
| Blue, yellow, green, purple, light grey | `#4cd6d6`, `#ffe628`, `#80d6a5`, `#b53ab2`, `#a1a8a8` | reports, tiles on Home, the logo |

- Blue, yellow and green are too light for text or thin lines on white. There, charts use a deeper shade of the same colour.
- **Every report has its own icon and colour** (`ReportIcon.tsx`): on its card, in the search and next to its title. They say
  nothing about the colours of partners in charts.
- Colour always belongs to something: a report, a product group, a series, a choice. There are no decorative shapes.

- **Spacing:** steps of 4 px. Table rows are 34 px high.
- **Radius:** 9 px for panels, 6 px for buttons and fields, 4 px for small parts. **Shadows:** a hint of one under panels, a real one
  only on what floats: dialogs, lists, messages.

## Typography

One typeface, **Archivo** (open licence, served by the app itself). Headings use its wider form.

| Use | Size |
|---|---|
| Home title, figures in tiles | 30 px |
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

- **Periods** are one lavender that gets stronger towards today: the full year, a year earlier, now. A period has the same colour
  in every report.
- **Partners** have fixed colours, in the order of the table: lavender, blue, fuchsia, yellow, purple, green, navy blue. An eighth
  is never added: the rest is grey.
- Both sets were tested for colour blindness (difference in OKLab, target 8). Light: at least 8.8 between any two partners. Dark:
  9.4 between neighbours, 7.9 between any two of the first five, 5.6 between any two of all seven. Some light colours have little
  contrast with white. So every report has a table with the same figures. The charts on Home link
  to theirs.
- One axis per chart, thin grid lines, a legend at the top left, and the figures on hover.

## Layout

- It looks and works like a desktop app. **The menu** is a navy bar on the left, with the sections in three groups. It is slim (icon above
  name) or wide (icon next to name). The button at its bottom changes that, and the browser remembers it. The first time, it is wide on
  windows of 1600 px and more.
- **The login page** (`/login`) stands outside the frame. Its drawings are cross-sections of aluminium profiles, not figures. Without the settings of
  the accounts (docs/ACCOUNTS.md), it says that they are not connected and sends nothing.
- **The toolbar** at the top has the search. Ctrl+K opens it everywhere. It finds reports, presets and pages.
- **The status line** at the bottom always shows the latest month, the source and the space used by the workspace.
- The app can be installed from Chrome or Edge (`manifest.webmanifest`), and then opens in its own window.
- **Home** is a dashboard. It starts with a navy band: the title, the two main ways to use the app, and the start of the tiles. Then: four product groups as tiles, all ten in a table, and the largest partners of the chosen one. Then the
  reports, a trend and your presets. Its figures are those of the reports "Division summary" and "Monthly trend".
- **Every other page** starts with the sign of its section, its title and actions. The settings of a report stay in view while scrolling. Reports with
  more than two blocks have tabs under the settings: they open a block, and mark the one in view.
- **A report** has one panel per block. The table and its chart are side by side, with the key findings below them. On screens
  narrower than 1440 px (or with less than 1328 px beside the menu), the chart comes last. Selecting a sentence marks it and its cells in yellow.
- Reports by month show the chart first, with the findings next to it.
- **A report card** has a small drawing of what the report looks like, in the report's colour. The shapes stand for no figures.
- Bars lie down, so that the names of countries stay readable.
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
