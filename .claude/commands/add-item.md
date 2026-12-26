---
description: Add a clothing item from a product link
argument-hint: <product url> [size or colour wishes]
---

Add this product to the closet: $ARGUMENTS

Follow "Adding an item" in CLAUDE.md step by step:

1. Fetch the page. Extract name, brand, price, colours, images, size chart, fabric and stretch, fit description, model height and size worn. JSON-LD and OpenGraph first. If the link names a colour, use that colour.
2. Missing or blocked: other regional sites of the brand, the brand's size guide, web search and reviews. Still nothing: ask me to paste the size chart or send screenshots, and stop there.
3. Decide whether the chart holds garment or body measurements, choose the category, convert to cm, double flat widths. Never make up a size chart. List every number the shop did not publish under `estimates`.
4. Download the images with `npm run image`, look at them, set colour and pattern.
5. Write `data/items/<slug>.json`, then run `npm run validate`, `npm run typecheck` and `npm test`.
6. Run `npm run shots -- <slug>` and `npm run fit -- <slug>`. Look at the PNGs and fix what is wrong.
7. Ask me: (a) commit and push, then send the Vercel URL of the item, (b) only screenshots, or (c) both. Commit nothing before I answer.
8. Report briefly: recommended size, the two or three most important fit points, what is estimated, and the screenshots.
