# Online Auctions / Static HTML

[Leia em português](./README.pt-BR.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE) ![Free](https://img.shields.io/badge/price-free-brightgreen)

An auction house with both of its sides, built with plain HTML, vanilla JavaScript and Tailwind CSS v4: the floor where bidders compete and the desk where the auctioneer runs the sale. Bidders get sales with a countdown, a lot page with gallery, condition report and a bid box that enforces the minimum increment, automatic bidding with a ceiling, a live bid history, and a "my bids" view that separates winning, outbid and won. The auctioneer gets CRUD for sales and lots, a reserve price that never leaks, bid cancellation, awards with the commission worked out, and vetted bidders. The current price is always the highest valid bid rather than a stored field, so cancelling a bid recalculates everything on the spot. Five sales, twenty-eight lots and a hundred and forty bids ship as seed data, persisted to `localStorage`, so nothing needs a backend.

Live preview: https://template.dev.br/preview/auction-html/

## Pages included

15 screens, covering the public site and the authenticated area:

- Home: featured sale with a live countdown, lots closing today, categories, how it works and recent awards
- Sales: every sale by status — scheduled, open, closed — with date, lot count and auctioneer
- Sale: description, notice, payment terms and the lot grid with filter and sorting
- Lot: gallery, description, condition report, bid box with the minimum increment and a per-second countdown, bid history and similar lots
- My bids: the lots you bid on, split into winning, outbid and won
- How it works: the steps, the fees and an FAQ accordion
- Login and Register: standalone auth screens
- Dashboard: open lots, bids today, value in play, award rate, a bids-per-day chart, lots closing and recent bids
- Sales admin: CRUD with opening and closing dates, commission, status and notice
- Lots: table with search and filters by sale, category and status, plus opening bid, increment and reserve
- Lot editor: four tabs — details, photos, pricing and bids, with bid cancellation
- Awards: sold lots with buyer, hammer price, commission and payment status
- Bidders: who is vetted for each sale, with document, limit and blocking
- Settings: profile, auction house, default rules, theme and language
- Not found: 404 page

## Tech stack

- Static HTML pages — one file per screen, no framework
- Tailwind CSS v4 compiled by the Tailwind CLI into `assets/css/tailwind.css`
- Vanilla JavaScript in `assets/js/`, loaded as classic scripts — no bundler at runtime
- State kept in `localStorage`, mirroring the store shape of the other stacks
- Client-side i18n from `assets/i18n/*.json` (en, es, pt-BR)
- ApexCharts 3.49 from a CDN
- Web app manifest and service worker for the installable PWA

## Requirements

- Node.js 18 or newer
- npm

## Getting started

```bash
npm install
npm run build
npm run dev
```

`npm run build` compiles the stylesheet; `npm run dev` serves the folder. Any static file server works — the pages have no build-time templating. Demo credentials:

- `leiloeiro@martelo.com` / `demo123`

Any non-empty email and password logs in; the pair above is the account suggested on the login screen and the one the seed data belongs to.

## Build for production

```bash
npm run build
```

Recompiles `assets/css/tailwind.css`. Deploy the folder as-is to any static host.

## Project structure

```
.
├── *.html             one file per screen
└── assets/
    ├── css/           app.css (source) and tailwind.css (built)
    ├── i18n/          en.json, es.json, pt-BR.json
    └── js/            data.js, query.js, state.js, i18n.js, format.js, icons.js, layout.js, au.js
```

## Theming and customization

Tailwind CSS v4 is configured in CSS, not in a JavaScript config file. The stylesheet imports Tailwind, declares the dark variant and defines the design tokens inside `@theme`: the Outfit font family, extra breakpoints and the brand color ramp (`--color-brand-25` through `--color-brand-950`). Semantic surface tokens use the `--tx-` prefix. Dark mode is a class on the root element, toggled at runtime and persisted. Category colours and icons are data, so adding a category is a data change rather than a template change.

## Internationalization

Three locales ship with the template: English, Spanish and Brazilian Portuguese. The browser language is detected on first load and the header switcher persists the choice. Plurals use the CLDR rules of the active language, so counts read correctly in all three. Dates, currency and durations are formatted per locale.

## The same system in other stacks

The same system exists in five stacks, all sharing the screens and the visual identity, and all of them are free:

- React 19: https://github.com/danilo62x/auction-react
- Vue 3.5: https://github.com/danilo62x/auction-vue3
- Angular 19: https://github.com/danilo62x/auction-angular
- Laravel 11 + Blade: https://github.com/danilo62x/auction-laravel

The full catalog of free and paid templates is at https://template.dev.br

## Support this project

This template is free and MIT licensed. If it saves you time, you can support the work with a donation at https://template.dev.br/doar?template=auction-html

## License

[MIT](./LICENSE), copyright 2026 Danilo Quinelato.
