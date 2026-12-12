-- Adds staff daily wage (used for wage cost in P&L) and an editable low-stock threshold.
-- Safe to run more than once. Does not change or delete existing data.
alter table public.staff add column if not exists daily_wage numeric(12,2) not null default 0;
alter table public.store_settings add column if not exists low_stock_threshold integer not null default 3;
