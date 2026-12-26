# modulo: tailored

A static site that shows clothes on a 3D body built from the owner's measurements. No backend, no database, no in-app AI: **you, Claude Code, are the engine**. When the owner pastes a product link, follow "Adding an item". `/add-item <url>` runs the same steps.

## Adding an item

1. **Fetch the product page** and extract name, brand, price, colours, images, size chart, fabric and stretch, fit description, and the model's height and size worn. Read JSON-LD and OpenGraph first, then the page's embedded JSON, then the visible text.
2. **If something is missing or the shop refuses**, look elsewhere in this order:
   - the same product on the brand's other regional sites (compare the product code)
   - the brand's own size guide
   - a web search, also for reviews ("runs small", "true to size")
   - **ask the owner** to paste the size chart or send screenshots

   Do not try to get past a block with tricks (fake logins, captcha solving, rotating identities). If the environment's network settings block the host, ask for exactly that host to be allowed.
3. **Never make up a size chart.** Every number the shop did not publish goes into `estimates` with a reason. If no chart can be found and the owner has none, stop and say so.
4. **Pick the category** (it chooses the garment template) and map the chart to garment measurements, see below.
5. **Images:** `npm run image -- <slug> <url> front` (and one or two more). It prints the main colour for `color.hex`. For a printed fabric cut a swatch: `npm run image -- <slug> <url> --swatch x,y,size`, then use `"pattern": {"kind": "image", "src": "/items/<slug>/swatch.webp", "scaleCm": <real width of the swatch>}`. Stripes and checks have their own kinds. Look at every image before you use it: captions in photos (model height, size worn) beat internal size codes in the page data.
6. **Write** `data/items/<slug>.json` (slug: brand and name in kebab case) and run `npm run validate && npm test`.
7. **Render:** `npm run shots -- <slug>`, then open the PNGs in `screenshots/<slug>/` and check them. Fix bunched cloth, wrong colours or clipping before showing anything. Run `npm run fit -- <slug>` for the report.
8. **Ask the owner** what they want: (a) commit and push, then send the item's Vercel URL (`https://<site>/item/<slug>`), (b) only screenshots, or (c) both. Do not commit before the answer. Vercel only updates the main site from its production branch (the repo's default branch), so say so if you pushed to another one.
9. **Report briefly:** recommended size, the two or three most important fit points, anything estimated, and the screenshots (card and front at least).

### Mapping a size chart

Everything is in **cm**. Schema and comments: `src/lib/data/schema.ts`.

- **Is it a garment chart or a body chart?** "Product measurements", "body width", "laid flat" are garment numbers and go into `garment`. "Chest 96 to 102, to fit" are body numbers and go into `body` as `[min, max]`. Never put body numbers into `garment`. Give both if the shop publishes both; the engine prefers `garment`.
- **Circumferences go all the way round.** Double every flat or half width: chest, waist, hips, hem, upper arm, cuff, thigh, knee, leg opening.
- `shoulder`: seam to seam across the back. `length`: neck point or centre back to hem. `rise`: front rise. `inseam`: crotch to hem.
- `sleeve` runs from the shoulder seam. If the chart measures from the **centre back**, subtract half the shoulder width.
- Inches: multiply by 2.54.
- Jeans sizes: W31 is a label, not a 78.7 cm waistband. Look for the real waist measurement.
- **Labels differ by region.** Uniqlo sells one and the same shirt as M in the US and as L in the Philippines. Use the chart that matches the shop in the link, and check that size range and one known value agree.
- Required: chest for tops and dresses, waist or hips for trousers and skirts. The rest is derived and flagged as estimated on the site.

### Judgement calls

- `fabric.stretchPct` is rarely published. Usual values, always listed under `estimates`: rigid woven cloth and denim 0, denim with 1% elastane 8, with 2% 15, woven with elastane 6 to 10, cotton jersey 15, jersey with elastane 30, rib knit 35, wool knit 20, fleece 10.
- `fit.intended` is what the shop says (slim, regular, relaxed, oversized), not what it looks like on the owner.
- `fit.runs`: -1 if reviews clearly say it runs small, +1 for large, else 0. It only shifts body charts.
- Leave `isDemo` out. It marks the invented `example-*` garments.

### What shops did last time (December 2026)

| Shop | Result |
|---|---|
| Uniqlo | Pages work. Product data: `/us/api/commerce/v5/en/products/<code>`. Garment chart: `https://www.uniqlo.com/<region>/en/size/<6 digits>_size.html`; US and UK refuse, `au` works with the same labels, `ph` is labelled one size higher. Photos are on `image.uniqlo.com`. |
| H&M, COS, ASOS, Zalando | Refuse automated requests (403). Ask for the size chart and photos. |
| Zara | Answers with a nearly empty page. Ask. |

Update this table when you learn something new.

## The owner's measurements

- Read in this order: the `PROFILE_JSON` environment variable, `data/profile.local.json` (ignored by git), `data/profile.json`.
- **The GitHub repo is public.** Anything in `data/profile.json` can be read by anyone, history included, whatever protection the website has. If the owner gives you measurements, say this once and ask where they should go before committing them. Never put them into commit messages, tests or examples.
- When measurements change, move the old ones to the top of `history` with their date, set `updated`, and set `isExample` to false.
- Afterwards run `npm run build:3d` and tell the owner how far the avatar is off per zone. Refresh thumbnails with `npm run shots -- --thumbs`.

## Commands

| | |
|---|---|
| `npm run dev` | build the 3D data, start the site |
| `npm run build` | validate, build 3D data, export to `out/` |
| `npm run build:3d [-- <slug>]` | fit the body, drape garments; unchanged items come from `.next/cache/modulo-3d` |
| `npm run shots -- <slug> [size]` | front, side, back, heatmap, share card into `screenshots/<slug>/` |
| `npm run fit -- <slug> [size]` | fit report as text |
| `npm run image -- <slug> <url> [name]` | product image and main colour |
| `npm run validate`, `npm test`, `npm run typecheck` | checks; run all three before a commit |

## How it works

- **Body** (`src/lib/body`): MakeHuman base mesh and morph targets (CC0, packed in `vendor/makehuman`). `fit.ts` solves for the morph weights that match the profile, `measure.ts` measures the finished mesh with a virtual tape, and the difference is shown on `/profile`.
- **Garments** (`src/lib/garment`): `templates.ts` drafts flat pattern pieces in cm, `sim.ts` sews and drapes them on the body at build time, `assemble.ts` adds collars, hems and fit zones. All sizes of an item share one mesh topology, which is what lets sizes morph.
- **Fit engine** (`src/lib/fit`): pure, deterministic TypeScript. `garment.ts` fills gaps in size charts and flags them, `engine.ts` turns differences into labels, scores and sentences. Change numbers there only together with a test.
- **Viewer** (`src/components/studio`): react-three-fiber. `details.ts` draws seams, pockets and prints on the pattern pieces.
- `public/generated/`, `screenshots/` and `out/` are never committed. `public/items/<slug>/render.webp` is.

## Rules

- Every 3D preview carries: "Approximation – real fit depends on cut, fabric and posture."
- Keep `noindex` (layout metadata, `robots.ts`, headers in `vercel.json`).
- Use only MakeHuman's CC0 data, never its AGPL code. No SMPL-family bodies (non-commercial).
- The mannequin always wears its grey base layer.
- Look: one typeface (Archivo, whose width axis carries the sizes), blue-grey ground, ink, tape-measure yellow only for sizes and focus. Sentence case, plain words, mobile first.
- Tests drape real cloth and take about 40 seconds. Run one file with `npx vitest run tests/fit.test.ts`.
