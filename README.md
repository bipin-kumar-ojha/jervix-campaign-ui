# Jervix Campaign Studio (`jervix-campaign-ui`)

Standalone SaaS frontend for **Jervix Email Campaign Studio** — separated from `jervix-website` with full user registration, login, workspace dashboard, audience management, HTML template studio, live previews, test email dispatch, and campaign delivery logs.

## Features

- **Authentication (SaaS multi-user)**: `/login`, `/register`, protected routes, session persistence, logout, and workspace profile settings (`/settings`).
- **Workspace Overview (`/dashboard`)**: KPI cards (contacts, templates, campaigns sent, delivery rate), quick actions, and recent campaigns table.
- **Campaign Studio (`/campaigns`)**:
  - **Step 1 — Audience**: Select from synced leads/contacts (searchable) or upload/paste CSV with quote-aware parsing, deduplication, email validation, and sample CSV download.
  - **Step 2 — Composer & Live Preview**: Load saved templates, edit internal campaign title, sender name/email, subject line, insert `{{name}}` and `{{business_name}}` merge tags at cursor, and inspect sandboxed Desktop/Mobile live HTML preview.
  - **Step 3 — Pre-Flight & Launch**: Save as Template modal, Send Test Email modal, and Launch Confirmation modal with summary review.
- **Contacts & Leads (`/contacts`)**: Searchable directory, Add Contact modal, CSV bulk import, delete, and one-click "Email Selected" handoff to Campaign Composer.
- **Email Templates (`/templates`, `/templates/new`, `/templates/:id/edit`)**: Full CRUD template library with preview modal, duplicate, `.html` file upload, starter HTML shells, merge tags, and Desktop/Mobile preview.
- **Campaign History (`/history`)**: Status filter (`All`, `Completed`, `Sending`, `Draft`), search, summary KPIs, and clickable rows opening a Recipient Delivery Breakdown drawer.

## Quick Start

```bash
npm install
cp .env.example .env
npm run dev
```

### Offline Demo Mode

To test the entire SaaS app immediately without a backend server running, set in `.env`:

```env
VITE_USE_MOCK=true
```

When `VITE_USE_MOCK=true`, accounts, contacts, templates, and campaign history persist in `localStorage`.

### Live API Mode

Set `VITE_USE_MOCK=false` (default) and point `VITE_API_BASE_URL` to your API origin (e.g., `https://api.jervix.com` or your local `jervix-campaign-api` server at `http://localhost:4000`).

See [API_CONTRACT.md](./API_CONTRACT.md) for the complete endpoint specification.

## Scripts

- `npm run dev` — Start Vite dev server
- `npm run build` — Type-check (`tsc -b`) and build for production
- `npm run lint` — Run ESLint
- `npm run preview` — Preview production build locally
