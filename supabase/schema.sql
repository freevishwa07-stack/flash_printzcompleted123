-- Flash Printz: Non-destructive Supabase Schema, RLS, Triggers, Realtime & Storage
-- Run in Supabase SQL Editor. Safe to re-run without dropping existing data.

create extension if not exists "pgcrypto";

-- ============================================================================
-- 1. USERS PROFILE TABLE (1:1 with auth.users)
-- ============================================================================
create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '',
  email text not null default '',
  phone text not null default '',
  role text not null default 'customer' check (role in ('customer', 'admin')),
  avatar text default '',
  addresses jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.users add column if not exists name text not null default '';
alter table public.users add column if not exists email text not null default '';
alter table public.users add column if not exists phone text not null default '';
alter table public.users add column if not exists role text not null default 'customer';
alter table public.users add column if not exists avatar text default '';
alter table public.users add column if not exists addresses jsonb not null default '[]'::jsonb;
alter table public.users add column if not exists created_at timestamptz not null default now();
alter table public.users add column if not exists updated_at timestamptz not null default now();

alter table public.users enable row level security;

-- Helper function to check admin role without recursive RLS lookups
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.users
    where id = auth.uid()
      and role = 'admin'
  );
$$;

-- Updated-at trigger helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_users_updated_at on public.users;
create trigger trg_users_updated_at
  before update on public.users
  for each row
  execute function public.set_updated_at();

-- Auto-create public.users row on Supabase Auth signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.users (id, name, email, phone, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'name', split_part(coalesce(new.email, ''), '@', 1)),
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'phone', ''),
    'customer'
  )
  on conflict (id) do update
    set email = excluded.email,
        name = case
          when public.users.name = '' then excluded.name
          else public.users.name
        end,
        phone = case
          when public.users.phone = '' then excluded.phone
          else public.users.phone
        end;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- Prevent non-admins from escalating their own role
create or replace function public.prevent_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_setting('role', true) = 'service_role' then
    return new;
  end if;

  if old.role is distinct from new.role and not public.is_admin() then
    raise exception 'Only administrators can modify user roles.';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_prevent_role_escalation on public.users;
create trigger trg_prevent_role_escalation
  before update on public.users
  for each row
  execute function public.prevent_role_escalation();

drop policy if exists "Users can view own profile or admins view all" on public.users;
create policy "Users can view own profile or admins view all"
  on public.users for select
  to authenticated
  using (auth.uid() = id or public.is_admin());

drop policy if exists "Users can update own profile or admins update all" on public.users;
create policy "Users can update own profile or admins update all"
  on public.users for update
  to authenticated
  using (auth.uid() = id or public.is_admin())
  with check (auth.uid() = id or public.is_admin());

drop policy if exists "Users can insert own customer profile" on public.users;
create policy "Users can insert own customer profile"
  on public.users for insert
  to authenticated
  with check (auth.uid() = id and role = 'customer');

-- ============================================================================
-- 2. PRODUCTS TABLE (Shared Catalog for Admin & Storefront)
-- ============================================================================
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  title text not null,
  category text not null,
  category_name text not null,
  short_description text not null default '',
  description text not null default '',
  base_price numeric(10, 2) not null check (base_price >= 0),
  base_mrp numeric(10, 2) not null default 0 check (base_mrp >= 0),
  discount_percent integer not null default 0 check (discount_percent >= 0 and discount_percent <= 95),
  offer_tag text not null default '',
  rating numeric(3, 2) not null default 4.8 check (rating >= 0 and rating <= 5),
  review_count integer not null default 0 check (review_count >= 0),
  images jsonb not null default '[]'::jsonb,
  sizes jsonb not null default '[]'::jsonb,
  finishes jsonb not null default '[]'::jsonb,
  tags jsonb not null default '[]'::jsonb,
  in_stock boolean not null default true,
  is_best_seller boolean not null default false,
  is_new boolean not null default false,
  is_customizable boolean not null default false,
  features jsonb not null default '[]'::jsonb,
  specifications jsonb not null default '{}'::jsonb,
  reviews_list jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.products add column if not exists slug text;
alter table public.products add column if not exists title text not null default '';
alter table public.products add column if not exists category text not null default '';
alter table public.products add column if not exists category_name text not null default '';
alter table public.products add column if not exists short_description text not null default '';
alter table public.products add column if not exists description text not null default '';
alter table public.products add column if not exists base_price numeric(10, 2) not null default 0;
alter table public.products add column if not exists base_mrp numeric(10, 2) not null default 0;
alter table public.products add column if not exists discount_percent integer not null default 0;
alter table public.products add column if not exists offer_tag text not null default '';
alter table public.products add column if not exists rating numeric(3, 2) not null default 4.8;
alter table public.products add column if not exists review_count integer not null default 0;
alter table public.products add column if not exists images jsonb not null default '[]'::jsonb;
alter table public.products add column if not exists sizes jsonb not null default '[]'::jsonb;
alter table public.products add column if not exists finishes jsonb not null default '[]'::jsonb;
alter table public.products add column if not exists tags jsonb not null default '[]'::jsonb;
alter table public.products add column if not exists in_stock boolean not null default true;
alter table public.products add column if not exists is_best_seller boolean not null default false;
alter table public.products add column if not exists is_new boolean not null default false;
alter table public.products add column if not exists is_customizable boolean not null default false;
alter table public.products add column if not exists features jsonb not null default '[]'::jsonb;
alter table public.products add column if not exists specifications jsonb not null default '{}'::jsonb;
alter table public.products add column if not exists reviews_list jsonb not null default '[]'::jsonb;
alter table public.products add column if not exists created_at timestamptz not null default now();
alter table public.products add column if not exists updated_at timestamptz not null default now();

create unique index if not exists idx_products_slug_unique on public.products (slug);

-- Relax NOT NULL on legacy columns from earlier product schemas if they exist
do $$
declare
  legacy_col text;
begin
  foreach legacy_col in array array[
    'name',
    'product_name',
    'price',
    'mrp',
    'selling_price',
    'original_price',
    'image',
    'image_url',
    'thumbnail',
    'stock',
    'stock_count',
    'quantity',
    'sku'
  ]
  loop
    if exists (
      select 1
      from information_schema.columns
      where table_schema = 'public'
        and table_name = 'products'
        and column_name = legacy_col
    ) then
      execute format('alter table public.products alter column %I drop not null', legacy_col);
    end if;
  end loop;
end $$;

alter table public.products enable row level security;

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
  before update on public.products
  for each row
  execute function public.set_updated_at();

drop policy if exists "Authenticated users can read products" on public.products;
drop policy if exists "Public can read products" on public.products;
create policy "Public can read products"
  on public.products for select
  to anon, authenticated
  using (true);

drop policy if exists "Admins can insert products" on public.products;
create policy "Admins can insert products"
  on public.products for insert
  to authenticated
  with check (public.is_admin());

drop policy if exists "Admins can update products" on public.products;
create policy "Admins can update products"
  on public.products for update
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins can delete products" on public.products;
create policy "Admins can delete products"
  on public.products for delete
  to authenticated
  using (public.is_admin());

-- ============================================================================
-- 3. ORDERS TABLE
-- ============================================================================
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text unique not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  customer_email text not null default '',
  status text not null default 'payment_pending' check (
    status in (
      'payment_pending',
      'order_placed',
      'artwork_approved',
      'in_production',
      'quality_checked',
      'shipped',
      'delivered',
      'cancelled'
    )
  ),
  items jsonb not null default '[]'::jsonb,
  shipping_address jsonb not null default '{}'::jsonb,
  delivery_speed text not null default 'standard',
  payment_method text not null default 'upi',
  payment_status text not null default 'pending' check (
    payment_status in ('paid', 'pending', 'unverified', 'unpaid')
  ),
  subtotal numeric(10, 2) not null default 0 check (subtotal >= 0),
  discount numeric(10, 2) not null default 0 check (discount >= 0),
  coupon_code text not null default '',
  delivery_fee numeric(10, 2) not null default 0 check (delivery_fee >= 0),
  tax numeric(10, 2) not null default 0 check (tax >= 0),
  total_amount numeric(10, 2) not null default 0 check (total_amount >= 0),
  tracking_number text not null default '',
  courier_name text not null default '',
  estimated_delivery text not null default '',
  upi_transaction_id text not null default '',
  payment_proof_url text not null default '',
  razorpay_order_id text default null,
  razorpay_payment_id text default null,
  razorpay_signature text default null,
  cancelled_at timestamptz default null,
  cancellation_reason text not null default '',
  cancelled_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.orders add column if not exists order_number text;
alter table public.orders add column if not exists customer_email text not null default '';
alter table public.orders add column if not exists status text not null default 'payment_pending';
alter table public.orders add column if not exists items jsonb not null default '[]'::jsonb;
alter table public.orders add column if not exists shipping_address jsonb not null default '{}'::jsonb;
alter table public.orders add column if not exists delivery_speed text not null default 'standard';
alter table public.orders add column if not exists payment_method text not null default 'upi';
alter table public.orders add column if not exists payment_status text not null default 'pending';
alter table public.orders drop constraint if exists orders_payment_status_check;
alter table public.orders add constraint orders_payment_status_check check (
  payment_status in ('paid', 'pending', 'unverified', 'unpaid')
);
alter table public.orders add column if not exists subtotal numeric(10, 2) not null default 0;
alter table public.orders add column if not exists discount numeric(10, 2) not null default 0;
alter table public.orders add column if not exists coupon_code text not null default '';
alter table public.orders add column if not exists delivery_fee numeric(10, 2) not null default 0;
alter table public.orders add column if not exists tax numeric(10, 2) not null default 0;
alter table public.orders add column if not exists total_amount numeric(10, 2) not null default 0;
alter table public.orders add column if not exists tracking_number text not null default '';
alter table public.orders add column if not exists courier_name text not null default '';
alter table public.orders add column if not exists estimated_delivery text not null default '';
alter table public.orders add column if not exists upi_transaction_id text not null default '';
alter table public.orders add column if not exists payment_proof_url text not null default '';
alter table public.orders add column if not exists razorpay_order_id text default null;
alter table public.orders add column if not exists razorpay_payment_id text default null;
alter table public.orders add column if not exists razorpay_signature text default null;
alter table public.orders add column if not exists cancelled_at timestamptz default null;
alter table public.orders add column if not exists cancellation_reason text not null default '';
alter table public.orders add column if not exists cancelled_by text not null default '';
alter table public.orders add column if not exists created_at timestamptz not null default now();
alter table public.orders add column if not exists updated_at timestamptz not null default now();

alter table public.orders enable row level security;

drop trigger if exists trg_orders_updated_at on public.orders;
create trigger trg_orders_updated_at
  before update on public.orders
  for each row
  execute function public.set_updated_at();

-- Protect payment status, totals, and Razorpay fields from non-admin tampering
create or replace function public.protect_order_payment_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_setting('role', true) = 'service_role' or public.is_admin() then
    return new;
  end if;

  if new.payment_status is distinct from old.payment_status
     or new.subtotal is distinct from old.subtotal
     or new.discount is distinct from old.discount
     or new.delivery_fee is distinct from old.delivery_fee
     or new.tax is distinct from old.tax
     or new.total_amount is distinct from old.total_amount
     or new.razorpay_order_id is distinct from old.razorpay_order_id
     or new.razorpay_payment_id is distinct from old.razorpay_payment_id
     or new.razorpay_signature is distinct from old.razorpay_signature then
    raise exception 'Unauthorized modification of payment or total fields.';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_order_payment_fields on public.orders;
create trigger trg_protect_order_payment_fields
  before update on public.orders
  for each row
  execute function public.protect_order_payment_fields();

drop policy if exists "Customers view own orders or admins view all" on public.orders;
create policy "Customers view own orders or admins view all"
  on public.orders for select
  to authenticated
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Customers insert unpaid payment_pending orders for self" on public.orders;
create policy "Customers insert unpaid payment_pending orders for self"
  on public.orders for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and status = 'payment_pending'
    and payment_status in ('pending', 'unverified')
    and razorpay_order_id is null
    and razorpay_payment_id is null
    and razorpay_signature is null
  );

drop policy if exists "Customers cancel own early orders or admins update all" on public.orders;
create policy "Customers cancel own early orders or admins update all"
  on public.orders for update
  to authenticated
  using (
    public.is_admin()
    or (
      auth.uid() = user_id
      and status in ('payment_pending', 'order_placed')
    )
  )
  with check (
    public.is_admin()
    or (
      auth.uid() = user_id
      and status = 'cancelled'
    )
  );

drop policy if exists "Admins or customers deleting cancelled own orders" on public.orders;
create policy "Admins or customers deleting cancelled own orders"
  on public.orders for delete
  to authenticated
  using (
    public.is_admin()
    or (auth.uid() = user_id and status = 'cancelled')
  );

-- ============================================================================
-- 4. SUPABASE REALTIME
-- ============================================================================
do $$
begin
  alter publication supabase_realtime add table public.products;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.orders;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

-- ============================================================================
-- 5. CLOUD STORAGE BUCKET & POLICIES (product-images)
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do update set public = true;

drop policy if exists "Public read access for product-images" on storage.objects;
create policy "Public read access for product-images"
  on storage.objects for select
  using (bucket_id = 'product-images');

drop policy if exists "Admins manage product images under products folder" on storage.objects;
create policy "Admins manage product images under products folder"
  on storage.objects for all
  to authenticated
  using (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = 'products'
    and public.is_admin()
  )
  with check (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = 'products'
    and public.is_admin()
  );

drop policy if exists "Customers upload custom artwork under own uid folder" on storage.objects;
create policy "Customers upload custom artwork under own uid folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] in ('custom-artwork', 'payment-proofs')
    and (storage.foldername(name))[2] = auth.uid()::text
  );

drop policy if exists "Customers read own custom artwork" on storage.objects;
create policy "Customers read own custom artwork"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'product-images'
    and (
      (storage.foldername(name))[1] = 'products'
      or (storage.foldername(name))[2] = auth.uid()::text
      or public.is_admin()
    )
  );

-- ============================================================================
-- 6. POSTGRES ROLE GRANTS (Prevents "permission denied for table ..." errors)
-- ============================================================================
grant usage on schema public to anon, authenticated, service_role;

grant select on table public.products to anon;
grant select, insert, update, delete on table public.users to authenticated;
grant select, insert, update, delete on table public.products to authenticated;
grant select, insert, update, delete on table public.orders to authenticated;

grant all privileges on table public.users to service_role;
grant all privileges on table public.products to service_role;
grant all privileges on table public.orders to service_role;

grant all privileges on all sequences in schema public to authenticated, service_role;

-- Refresh PostgREST schema cache so new columns and grants take effect immediately
notify pgrst, 'reload schema';
