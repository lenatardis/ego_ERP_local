# Ego ERP - live demo

Admin panel of Ego, a textile business: warehouse, fabrics and arrivals, product catalog, kit templates and prices, vendors, production stages by role, and payments linked to the CRM.

- **ERP (this repo):** https://lenatardis.github.io/ego_ERP_local/
- **CRM (linked app):** https://lenatardis.github.io/ego_CRM_local/ - repo [ego_CRM_local](https://github.com/lenatardis/ego_CRM_local)

Demo logins are shown on the sign-in page. All data is fictional. Ukrainian and English.

## How it works

The original backend was shut down, so the ERP was restored as a working demo whose backend runs inside the browser.

- **Backend in the browser.** [Mock Service Worker (MSW)](https://mswjs.io/) answers about 63 API endpoints. The app code still makes ordinary `fetch` calls to its usual API paths; a service worker answers them with the real business rules (approvals, payment links, production stages, prices, stock).
- **Two apps, one data layer.** The ERP and the CRM are served from one origin and share orders, customers, payment bills, sources, prices and production status through `localStorage`. An order paid in the CRM shows in the ERP; a production stage finished in the ERP updates the order in the CRM.
- **Consistent data.** A versioned store with a generation id: when the shared data is reset, each app drops the private records that pointed at it, so nothing refers to data that no longer exists.
- **Seed generated from code.** Demo data comes from a seeded random generator, identical in both repos (`src/mocks/shared/`, checked by `pnpm check:shared`), so every visitor starts from the same data.
- **Built for real use.** The service worker is woken up again after Chrome stops it in an idle tab, and a new deploy is picked up on the next visit instead of a stale bundle.
- **Private sandbox per visitor.** Every change stays in the visitor's own browser; nobody can break the demo for anyone else.
- **No running costs.** Static hosting on GitHub Pages, deployed by GitHub Actions on every push to `master`.

Stack: React 19, Vite, Redux Toolkit, MUI, React Router, MSW, i18next.

## Run locally

```bash
pnpm install
pnpm dev                 # http://localhost:5173
pnpm build
pnpm check:shared        # shared seed identical to the CRM repo (needs it next to this one)
pnpm check:i18n          # missing English texts
```

To see the ERP and the CRM share data locally, run both under one origin with `pnpm same-origin` (see `scripts/same-origin.mjs`).
