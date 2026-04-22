-- Replace generic classification/node/correspondence with per-taxonomy tables + explicit maps.
create extension if not exists vector;

-- Drop legacy objects from previous migration (if present)
drop policy if exists "Allow public read classification" on public.classification;
drop policy if exists "Allow public read node" on public.node;
drop policy if exists "Allow public read correspondence" on public.correspondence;
drop table if exists public.correspondence cascade;
drop table if exists public.node cascade;
drop table if exists public.classification cascade;

-- ---- Hierarchy tables (one per system; embedding placeholders for future use) ----

create table if not exists public.cpc_2_1_node (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  label text not null,
  parent_code text,
  level integer,
  is_leaf boolean not null default false,
  embedding_label vector(1536),
  embedding_hierarchy vector(1536)
);

create table if not exists public.hs_2017_node (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  label text not null,
  parent_code text,
  level integer,
  is_leaf boolean not null default false,
  embedding_label vector(1536),
  embedding_hierarchy vector(1536)
);

create table if not exists public.hs_2022_node (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  label text not null,
  parent_code text,
  level integer,
  is_leaf boolean not null default false,
  embedding_label vector(1536),
  embedding_hierarchy vector(1536)
);

create table if not exists public.isic_rev_4_node (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  label text not null,
  parent_code text,
  level integer,
  is_leaf boolean not null default false,
  embedding_label vector(1536),
  embedding_hierarchy vector(1536)
);

create index if not exists cpc_2_1_node_parent_idx on public.cpc_2_1_node (parent_code);
create index if not exists hs_2017_node_parent_idx on public.hs_2017_node (parent_code);
create index if not exists hs_2022_node_parent_idx on public.hs_2022_node (parent_code);
create index if not exists isic_rev_4_node_parent_idx on public.isic_rev_4_node (parent_code);

-- ---- Official correspondence (one row per source table line) ----

create table if not exists public.cpc21_hs2017_map (
  hs_2017_code text not null references public.hs_2017_node (code) on update cascade on delete restrict,
  cpc_code text not null references public.cpc_2_1_node (code) on update cascade on delete restrict,
  hs_partial boolean not null default false,
  cpc_partial boolean not null default false,
  primary key (hs_2017_code, cpc_code)
);

create index if not exists cpc21_hs2017_map_cpc_idx on public.cpc21_hs2017_map (cpc_code);

create table if not exists public.cpc21_isic_rev4_map (
  cpc_code text not null references public.cpc_2_1_node (code) on update cascade on delete restrict,
  isic_code text not null references public.isic_rev_4_node (code) on update cascade on delete restrict,
  cpc_partial boolean not null default false,
  isic_partial boolean not null default false,
  primary key (cpc_code, isic_code)
);

create index if not exists cpc21_isic_rev4_map_isic_idx on public.cpc21_isic_rev4_map (isic_code);

-- ---- RLS: read-only public reads ----

alter table public.cpc_2_1_node enable row level security;
alter table public.hs_2017_node enable row level security;
alter table public.hs_2022_node enable row level security;
alter table public.isic_rev_4_node enable row level security;
alter table public.cpc21_hs2017_map enable row level security;
alter table public.cpc21_isic_rev4_map enable row level security;

create policy "read cpc_2_1_node" on public.cpc_2_1_node for select to anon, authenticated using (true);
create policy "read hs_2017_node" on public.hs_2017_node for select to anon, authenticated using (true);
create policy "read hs_2022_node" on public.hs_2022_node for select to anon, authenticated using (true);
create policy "read isic_rev_4_node" on public.isic_rev_4_node for select to anon, authenticated using (true);
create policy "read cpc21_hs2017_map" on public.cpc21_hs2017_map for select to anon, authenticated using (true);
create policy "read cpc21_isic_rev4_map" on public.cpc21_isic_rev4_map for select to anon, authenticated using (true);
