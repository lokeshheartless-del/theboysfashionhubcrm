create table if not exists public.store_settings(owner_id uuid primary key references auth.users(id) on delete cascade,shop_name text not null default 'The Boys Fashion Hub',instagram_id text not null default 'theboysfashionhub07',shop_phone text not null default '9676069067',owner_phone text not null default '9676069067',address text not null default 'Uravakonda, Opposite MRO Office, 1st Floor, Shop No. 14',bill_footer text not null default 'Thank you for shopping with us!',updated_at timestamptz not null default now());
alter table public.store_settings enable row level security;
drop policy if exists store_settings_owner_all on public.store_settings;
create policy store_settings_owner_all on public.store_settings for all to authenticated using ((select auth.uid())=owner_id) with check ((select auth.uid())=owner_id);
grant select,insert,update on public.store_settings to authenticated;
