# Font licences

BillFlow self-hosts every typeface it uses. The font files are installed from
the [Fontsource](https://fontsource.org) npm packages, bundled into `dist/assets`
by Vite at build time and served from the same origin as the app. No font CDN is
contacted at runtime.

| Family | Role in BillFlow | Package | Licence |
| --- | --- | --- | --- |
| Instrument Serif (400, 400 italic) | Brand, greetings, page and section titles | `@fontsource/instrument-serif` | SIL OFL 1.1 — `instrument-serif-OFL.txt` |
| DM Sans (variable weight) | Body, buttons, navigation, forms, all amounts (tabular figures) | `@fontsource-variable/dm-sans` | SIL OFL 1.1 — `dm-sans-OFL.txt` |
| Noto Sans Devanagari (variable) | Hindi and Marathi | `@fontsource-variable/noto-sans-devanagari` | SIL OFL 1.1 — `noto-sans-devanagari-OFL.txt` |
| Noto Sans Telugu (variable) | Telugu | `@fontsource-variable/noto-sans-telugu` | SIL OFL 1.1 — `noto-sans-telugu-OFL.txt` |
| Noto Sans Tamil (variable) | Tamil | `@fontsource-variable/noto-sans-tamil` | SIL OFL 1.1 — `noto-sans-tamil-OFL.txt` |
| Noto Sans Bengali (variable) | Bengali | `@fontsource-variable/noto-sans-bengali` | SIL OFL 1.1 — `noto-sans-bengali-OFL.txt` |

The licence texts in this folder are copied verbatim from each package and are
also served by the Docker image at `/licenses/fonts/`.
