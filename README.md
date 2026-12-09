# Ego ERP – warehouse, production and accounting for a bedding manufacturer

A working ERP admin panel with six roles: warehouse and fabric arrivals, a bedding catalogue and prices, production stages from cutting to packing, and accounting that ties customer payments to the CRM's orders – plus an AI assistant that answers for the logged-in role. The original backend was shut down; the app now runs entirely in the browser and shares its data with a companion CRM.

**[Open the live demo →](https://lenatardis.github.io/ego_ERP_local/)** · companion CRM: [live](https://lenatardis.github.io/ego_CRM_local/) · [repo](https://github.com/lenatardis/ego_CRM_local)

Demo logins are on the sign-in page (pick a role, the fields fill in; each role gets a hint on what to try). All data is fictional. Ukrainian and English, desktop and phone.

![The bank statement with the AI assistant matching a payment to a CRM bill](docs/screenshots/erp-assistant.jpg)

## What you can try

- **Roles:** log in as the administrator, accountant, storekeeper, cutter, seamstress or packer – each sees its own menu and work queue.
- **Production:** as the cutter, choose a roll and cut; as the seamstress, sew; as the packer, pack – the CRM order moves on with every stage and becomes Ready to ship.
- **Accounting:** as the accountant, approve a customer's receipt in "CRM payments", or link a bank payment to a bill in "Order payments" (the ERP suggests matches) – the CRM order becomes Paid.
- **Prices:** change a bedding set's price – the CRM calculator charges it at once for the sources of that price list.
- **Warehouse:** record a fabric arrival – the new rolls appear in stock, with rack and cell.
- **Ask the assistant** in any role: "Which customer receipts are under review?", "Which of my orders are being cut?", "How many wool blankets are there and where are they?"

## Screenshots

| | |
|---|---|
| ![Fabrics in stock](docs/screenshots/erp-fabrics.jpg) | ![The cutter's production queue](docs/screenshots/erp-production.jpg) |
| Stock: rolls and metres per fabric, with locations | Production: the cutter's queue with photos, contents and barcodes |
| ![CRM payments](docs/screenshots/erp-crm-payments.jpg) | ![The packer's queue on a phone](docs/screenshots/erp-phone.jpg) |
| CRM payments: bills to approve or decline | The packer's queue on a phone |

## How it works

- **Backend in the browser.** [Mock Service Worker](https://mswjs.io/) answers about 63 API endpoints with the business rules: approvals, payment links, production stages, prices, stock. The app still makes its ordinary `fetch` calls; the mock layer was added in TypeScript after the original server was gone.
- **Two apps, one data layer.** The ERP and the [CRM](https://github.com/lenatardis/ego_CRM_local) share orders, customers, bills, sources, prices and production status on one origin: a stage finished here updates the order in the CRM, a bill created there shows up here.
- **AI assistant by role.** A chat answers questions about the visitor's own data and how the ERP works, limited to the logged-in role's pages like the menu. Its lookups run in the browser against the same API, read only; a small serverless function ([ego_assistant](https://github.com/lenatardis/ego_assistant)) holds the Gemini key, searches the role's help by meaning and enforces usage limits.
- **Private sandbox per visitor.** Every visitor starts from the same seeded data, and every change stays in their own browser.
- **No running costs.** GitHub Pages, deployed by GitHub Actions on every push; the assistant runs on the free tiers of Vercel, Neon and Gemini.

Stack: React 19, Vite, Redux Toolkit, MUI, React Router, i18next; mock layer: MSW, TypeScript; assistant: Gemini via a Vercel Function.

## Run locally

```bash
pnpm install
pnpm dev                 # http://localhost:5173
pnpm build
pnpm check:shared        # files shared with the CRM repo are identical (needs it next to this one)
pnpm check:i18n          # missing English texts
```

Both apps on one origin, sharing data: `pnpm same-origin` (see `scripts/same-origin.mjs`). The assistant shows only when the build has its address: put `VITE_ASSISTANT_URL=http://localhost:3100/api/chat` in `.env.local` and run the function from `ego_assistant` (`npm run dev`).
