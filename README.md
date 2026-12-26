# modulo: tailored

Clothes on a 3D body built from your own measurements. Every size is drafted as a sewing pattern from the shop's size chart, sewn together and draped on your body, so an L really looks different from an M. A fit report says where it is tight, loose or right, and which size to take.

It is a static site: no backend, no database, no AI inside. You add clothes by pasting a product link into Claude Code.

> Approximation – real fit depends on cut, fabric and posture.

## Your measurements

Fill in [`data/profile.json`](data/profile.json). It ships with example values and `"isExample": true`; set that to `false` once the numbers are yours. All lengths are in cm, weight in kg. Only height, chest, waist and hips are required.

| Field | How to measure |
|---|---|
| `height` | barefoot, against a wall |
| `weight` | optional, a check for the avatar only |
| `chest` | tape level around the fullest part, arms down |
| `waist` | the narrowest part, above the navel |
| `hips` | the fullest part of the seat |
| `neck` | where a shirt collar sits |
| `shoulderWidth` | straight line between the bony tips of both shoulders |
| `armLength` | shoulder tip to wrist bone, arm hanging |
| `upperArm` | fullest part, relaxed |
| `inseam` | crotch to floor, barefoot |
| `thigh` | just below the crotch |
| `calf` | fullest part |
| `shoeSizeEU` | EU size, shown on the profile page only |

- `baseShape`: `female`, `male` or `neutral`. The starting shape before your numbers are applied.
- `fitPreference`: `slim`, `regular`, `relaxed` or `oversized` for tops, outerwear, trousers and dresses.
- `history`: older measurements with a date, newest first.

`/profile` shows how far the finished avatar is from each number, usually a few millimetres.

### Keeping them private

**This repository is public. Whatever you commit to `data/profile.json` can be read by anyone on GitHub, including older versions, even if the website is protected.** Three ways to deal with that:

1. Make the repository private (GitHub: Settings, General, Danger Zone, Change visibility). The simplest option.
2. Keep it public and put the measurements into Vercel: Project, Settings, Environment Variables, name `PROFILE_JSON`, value = the whole content of your profile file. On your own computer use `data/profile.local.json`, which git ignores.
3. Accept that they are public.

After changing measurements, run `npm run shots -- --thumbs` so the closet pictures show the new body (or ask Claude Code to).

With option 2, the thumbnails in `public/items/*/render.webp` and the generated 3D body still show your shape, without numbers. The thumbnails are committed; the body is only on the website.

## Deploying to Vercel

1. On vercel.com choose Add New, Project and import this repository. Vercel recognises Next.js; no settings needed.
2. Deploy. Every push to the production branch redeploys. Vercel uses `main` if there is one, otherwise the repository's default branch, which is `claude/vibrant-curie-h37eji` right now. You can change it under Settings, Environments, Production. Other branches get preview URLs.

The build takes about a minute the first time. Later builds only redo the garments that changed.

### Deployment Protection

Your measurements are on the site, so lock it:

1. Open the project in Vercel, then Settings, Deployment Protection.
2. Under Vercel Authentication, switch it on and choose **All Deployments**. The default, Standard Protection, leaves your production address open to everyone.
3. Save, then open the site in a private window. You should see a Vercel login.

This is free on every plan and lets in only people with access to your Vercel project. Password Protection, which needs no Vercel account, is a paid add-on.

The site also asks search engines to stay away (`noindex` in the pages, `robots.txt` and an `X-Robots-Tag` header). That is a request, not a lock.

## Adding clothes

Open the repository in Claude Code and paste a product link, or type:

```
/add-item https://www.uniqlo.com/us/en/products/E455365-000/00
```

Claude reads the page, finds the size chart, writes `data/items/<slug>.json`, renders the item and asks whether to push it or only send screenshots. The rules it follows are in [`CLAUDE.md`](CLAUDE.md).

- **Many shops block automated requests** (H&M, COS, ASOS and Zalando did when this was built). Claude will then ask you to paste the size chart or send screenshots.
- **In a cloud session** every shop has to be allowed first, often together with its image server, in the environment's network settings.
- Numbers the shop does not publish are marked "est." in the fit report and listed under "What is estimated here".
- Product photos belong to the shops. In a public repository you are republishing them. Leave `images` empty if you do not want that.

To remove an item, delete `data/items/<slug>.json` and `public/items/<slug>/`. The `example-*` garments are invented and can go the same way, though the draping tests use them.

## Running it yourself

Needs Node 22 or newer.

```bash
npm install
npm run dev                      # http://localhost:3000
npm run shots -- <slug> [size]   # screenshots and share card in screenshots/<slug>/
npm run fit -- <slug> [size]     # fit report as text
npm test
```

`npm run shots` needs a browser. If Playwright is not installed: `npm install --no-save playwright && npx playwright install chromium`.

## What it can and cannot do

- Eleven kinds of clothing from four pattern families: tops (T-shirt to coat), dresses, trousers and shorts, skirts.
- Plain colours, stripes, checks and repeating prints. No logos, placed graphics or unusual cuts such as wraps and asymmetry.
- The cloth is draped once in a standing pose. It shows room, length and folds, not how a garment feels when you sit or reach.
- The avatar matches your measurements, not your face or posture.

## Credits

Body: base mesh and morph targets from [MakeHuman](http://www.makehumancommunity.org/), released under CC0, see [`vendor/makehuman/LICENSE.md`](vendor/makehuman/LICENSE.md). Typeface: Archivo, SIL Open Font License.
