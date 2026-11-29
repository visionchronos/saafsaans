# Self-hosted fonts

The design uses two variable WOFF2 families, loaded by `src/styles.css` from
this folder. Both are licensed under the SIL Open Font License 1.1 and are
available from Google Fonts:

| File | Family | Axes used |
| --- | --- | --- |
| `anybody.woff2` | [Anybody](https://fonts.google.com/specimen/Anybody) | `wght` 100-900, `wdth` 50-150 |
| `public-sans.woff2` | [Public Sans](https://fonts.google.com/specimen/Public+Sans) | `wght` 100-900 |

Download the variable Latin WOFF2 files from Google Fonts and save them here
under exactly those names. No other build step is needed: `@font-face` already
points at `/fonts/anybody.woff2` and `/fonts/public-sans.woff2`.

If the files are absent the site still works - headings and body text fall back
to the system stack in `--display` and `--text` - but the condensed bulletin
look depends on them.
