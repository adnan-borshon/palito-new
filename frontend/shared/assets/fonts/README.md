# Developer Typography Guide (Bengali & English)

Fonts in Palito are **strictly developer-controlled** in one file:
[`frontend/shared/src/typography.ts`](../../src/typography.ts).

## Switching Built-In Presets (2-Line Change)

Open `frontend/shared/src/typography.ts` and change:

```ts
export const ACTIVE_BENGALI_FONT: BengaliFontId = 'anek-bangla';
export const ACTIVE_ENGLISH_FONT: EnglishFontId = 'plus-jakarta-sans';
```

### Available Bengali Presets (`BengaliFontId`)
| ID | Font | Style |
| --- | --- | --- |
| `'anek-bangla'` | Anek Bangla *(default, offline bundled)* | Clean geometric sans-serif |
| `'noto-serif-bengali'` | Noto Serif Bengali | Classic book / newspaper Bangla serif |
| `'noto-sans-bengali'` | Noto Sans Bengali | Crisp neutral Bangla UI sans-serif |
| `'hind-siliguri'` | Hind Siliguri | Popular modern Bangladeshi UI sans-serif |
| `'tiro-bangla'` | Tiro Bangla | Literary print Bangla serif |
| `'baloo-da-2'` | Baloo Da 2 | Friendly rounded Bangla UI font |
| `'mina'` | Mina | Minimal geometric Bangla sans-serif |
| `'galada'` | Galada | Expressive calligraphic display serif |
| `'shadhinota'` | Shadhinota *(custom local font slot)* | Heritage Bangla serif (see below) |

### Available English Presets (`EnglishFontId`)
| ID | Font | Style |
| --- | --- | --- |
| `'plus-jakarta-sans'` | Plus Jakarta Sans *(default, offline bundled)* | Modern fintech geometric sans-serif |
| `'times-new-roman'` | Times New Roman *(native OS serif, offline)* | Classic formal editorial serif |
| `'inter'` | Inter | High-legibility UI sans-serif |
| `'merriweather'` | Merriweather | Screen-optimized editorial serif |
| `'lora'` | Lora | Warm literary serif (pairs well with Noto Serif Bengali) |
| `'playfair-display'` | Playfair Display | High-contrast display/editorial serif |
| `'dm-sans'` | DM Sans | Minimal geometric sans-serif |
| `'source-sans-3'` | Source Sans 3 | Humanist sans-serif for dense clinical/finance tables |
| `'ibm-plex-sans'` | IBM Plex Sans | Institutional banking/fintech sans-serif |

## Adding Custom Local Fonts (e.g., Shadhinota, SolaimanLipi, Li Ador Noirrit)

Fonts like **Shadhinota** or **SolaimanLipi** are not hosted on Google Fonts. To use them:

1. **Web (`frontend/web`):**
   - Place `Shadhinota-Regular.woff2` (and optionally `Shadhinota-Bold.woff2`) inside `frontend/web/public/fonts/`.
   - Uncomment the `@font-face` block for `Shadhinota` in `frontend/web/src/app/globals.css`.
   - Set `ACTIVE_BENGALI_FONT = 'shadhinota'` in `frontend/shared/src/typography.ts`.
   - *(If the local file is not present yet, Web automatically falls back to `SolaimanLipi`, `Kalpurush`, or `Noto Serif Bengali`.)*

2. **Mobile (`frontend/mobile`):**
   - Place `Shadhinota-Regular.ttf` (and optionally `Shadhinota-Bold.ttf`) inside `frontend/mobile/assets/palito/fonts/`.
   - Uncomment the `shadhinota` local `require(...)` entries in `frontend/mobile/src/theme/use-app-fonts.ts`.
   - Add the `.ttf` paths to the `expo-font` plugin array in `frontend/mobile/app.json` before creating a production EAS build.
