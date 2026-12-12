# The Boys Fashion Hub — POS & CRM

React + Vite POS/CRM using Supabase for owner-authenticated data storage. Features include product variants, persistent cart, checkout RPC, inventory adjustments, customer records, expenses, staff attendance and wages, P&L, editable shop settings, logo receipt printing and WhatsApp bill sharing.

## Setup

1. `npm install`
2. Copy `.env.example` to `.env`.
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to the project's Supabase URL and publishable/anon key.
4. Apply the SQL migrations in `supabase/migrations/` in filename order in the existing Supabase project's SQL Editor. Review the SQL and confirm the target project before running it.
5. Run `npm run dev` or `npm run build`.

Existing Supabase tables and RPC functions are reused. Never put a service-role key in browser code or commit real environment values.

## Access and data security

The app currently uses Supabase email magic-link authentication and owner-scoped Row Level Security. This is intentional: a public URL by itself is not private. Do not disable RLS or expose the service-role key to remove the sign-in screen. If passwordless access without a sign-in step is required, implement a server-side access gate and authorization layer before changing database policies.

The app's owner email allow-list is configured in `src/main.jsx`. Supabase Auth must permit that owner to sign in.

## Default editable receipt details

The Boys Fashion Hub · @theboysfashionhub07 · 9676069067 · Uravakonda, Opposite MRO Office, 1st Floor, Shop No. 14.

## Bills as image and WhatsApp

- **Image:** Sales, Customer History and the save-bill confirmation can save the bill as a PNG (logo, items, totals and footer).
- **WhatsApp:** on a phone, the share sheet can open with the bill image attached; choose WhatsApp and the customer. On a computer, the image downloads and WhatsApp opens with the bill text; attach the image there.
- Fully automatic sending needs the WhatsApp Business API (Meta), a server-side integration and a verified business account.

## Deployment

Configure the two Vite environment variables above in the Vercel project's Production, Preview and Development environments, then deploy the `main` branch. The live app must point to the existing Supabase project; do not create a new Supabase project or replace the database when deploying.
