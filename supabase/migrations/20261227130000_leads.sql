-- Demo requests from the landing. It writes with the public key and can only add rows, so the
-- landing never holds a key that opens the stores' data. Read them in the Supabase dashboard.
create table if not exists leads (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  phone text,
  created_at timestamptz not null default now()
);

-- An earlier landing left this table with a stock_method column and without these two.
alter table leads drop column if exists stock_method;
alter table leads
  add column if not exists business_type text not null,
  add column if not exists store_count text not null,
  drop constraint if exists leads_business_type_check,
  drop constraint if exists leads_store_count_check,
  add constraint leads_business_type_check
    check (business_type in ('supermercado', 'especializada', 'obrador', 'distribuidor')),
  add constraint leads_store_count_check check (store_count in ('1', '2-3', '4-10', '10+')),
  add constraint leads_largo_check
    check (length(name) between 1 and 120 and length(email) between 3 and 200 and length(phone) <= 40);

alter table leads enable row level security;
revoke all on leads from anon, authenticated;
grant insert (name, email, phone, business_type, store_count) on leads to anon;
grant all on leads to service_role;
create policy leads_alta on leads for insert to anon with check (true);
