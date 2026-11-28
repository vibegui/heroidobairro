# Product

<!-- impeccable:product-schema 1 -->

Scope: the one-page sites the Herói do Bairro generator builds for neighborhood businesses (src/site). Not the Herói do Bairro landing (public/index.html).
Facts below were inferred from the brief in .deslop/ (taste.md, profile.md, audit-site.md) without a live interview.

## Platform

web

## Users
- Visitors (primary): a neighbor or tourist on a phone who found the business on Google or got the link on WhatsApp, deciding in seconds whether it looks good and whether it is open now.
- Owners: small Brazilian neighborhood businesses (padaria, restaurante, boteco, salão, barbearia, açaí, doceria, oficina, chaveiro, loja de roupa) without a site. They are shown the site by a "herói" and decide whether to buy it.

## Product Purpose
Each generated site exists to create desire (photo, atmosphere, a menu that makes you hungry) and turn it into contact (WhatsApp, call, directions), with hours and address always at hand. It is not a store for selling online and not the place for the full story of the house.

## Positioning
Built from the business's real data (Google Places: name, address, hours, photos, rating, real reviews); copy written by a model but facts never invented. Each site should look like it belongs to that business, not to a template.

## Capabilities and Constraints
- Static HTML rendered once per business (src/site/render.ts), sections from a fixed library with variants (src/site/sections), a "personality" picks the visual world (src/site/personality.ts).
- Only client JS: the "aberto agora" status.
- Must look finished with missing data: no photo, only a landline, no reviews, low rating, no prices, long names.
- Pages are deco page blocks, so a future Site Editor can edit content and switch variants.
- pt-BR, spoken register, no em dash.

## Evidence on Hand
Real data comes from Google Places in production. In the lab, fixtures in src/site/fixtures.ts with AI-generated photos in public/assets/lab. Prices only when they appear in the input; quotes only when real.

## Product Principles
- The business leads: name, what it is and where, visible in the first screen.
- One action at a time: WhatsApp (or call), always within thumb reach on phones.
- Facts over decoration: hours, address and real reviews are the proof.
- Every site distinct, none ugly: personality tokens on a disciplined shared structure.
