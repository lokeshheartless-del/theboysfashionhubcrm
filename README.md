# The Boys Fashion Hub — POS & CRM

React + Vite project with Supabase auth/data, product variants, persistent cart, checkout RPC, inventory adjustments, customer records, expenses, staff attendance, P&L, editable shop settings, logo receipt printing and WhatsApp bill sharing.

## Setup
1. `npm install`
2. Copy `.env.example` to `.env`; add Supabase URL and publishable/anon key.
3. Apply `supabase/migrations/20261211_store_settings.sql` in Supabase SQL Editor.
4. `npm run dev` or `npm run build`.

Existing Supabase tables and RPC functions are reused. Never put a service-role key in browser code.

## Default editable receipt details
The Boys Fashion Hub · @theboysfashionhub07 · 9676069067 · Uravakonda, Opposite MRO Office, 1st Floor, Shop No. 14.

## Migration to apply (once)
`supabase/migrations/20261211_features_wages_threshold.sql` adds `staff.daily_wage` and `store_settings.low_stock_threshold`. Apply it before deploying this version.

## Bills as image and WhatsApp
- **Image:** Sales, Customer History and the save-bill confirmation have an Image button that saves the bill as a PNG (logo, items, totals, footer).
- **WhatsApp:** on a phone, the share sheet opens with the bill image attached; choose WhatsApp and the customer. On a computer, the image downloads and WhatsApp opens with the bill text; attach the image there.
- Fully automatic sending needs the WhatsApp Business API (Meta), which requires a server and a verified business account.
