# Catalog seed shared by the ERP and CRM demos

ERP-owned catalog data – fabrics and fabric rolls, warehouse structure, finished products (warehouse items),
calculator templates (product types, component / kit templates, kit sizes, options), pricelists, prices – and
the ERP seed modules they are generated from (vendors, fabric arrivals, ERP demo users), all in one PRNG chain.
`pricing.ts` is the CRM's price rule (`priceFor`: order source pricelist → default list) and the fabric → kit
product type link; the shared seed (`../seed.ts`) uses it to price the seed orders' carts, from which order
totals, bills and bank statement amounts are derived – so changing prices here changes those too.

The files in this folder are **identical in both repos** (`ego_ERP_local/src/mocks/shared/catalog/` and
`ego_CRM_local/src/mocks/shared/catalog/`): edit them in the ERP, copy them to the CRM and run
`node scripts/check-shared-seed.mjs`. The ERP keeps `src/mocks/data/<name>.js` as re-exports, so its handlers
import them as before. The CRM serves this data read-only (workspace `CLAUDE.md`, "Cross-app contract"); pricelists and prices are
only the seed of shared collections the ERP edits live (step 11), which `pricing.ts` `priceFor` takes as `live`.

`en.ts` (2026-11-18) holds the English names of this catalog for the English version of the demos: the seed stays
Ukrainian, and the mocks translate names with `localizeCatalogText` when they answer in English.

The only app-specific input is `src/mocks/appBaseUrl.js` (one per repo): the base URL demo media
(`public/demo/media/`, also identical in both repos) is served under.

TypeScript (2026-12-08): the files in this folder, `../seed.ts`, `../mswRecovery.ts` and `../types.ts` (the record
shapes shared by both apps – orders, customers, bills, production, sources, pricelists, prices) are TypeScript,
strict mode, checked with TypeScript 4.9 in both repos (the newest Create React App 5 accepts) – `npm run typecheck`
in the CRM, `pnpm typecheck` in the ERP. The apps' own code, mocks included, is JavaScript and imports them as before.
