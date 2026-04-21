-- Industry classification explorer — core schema (deterministic data only)

create table if not exists public.classification (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  label text not null,
  version text not null
);

create table if not exists public.node (
  id uuid primary key default gen_random_uuid(),
  classification_id uuid not null references public.classification (id) on delete cascade,
  code text not null,
  label text not null,
  parent_code text,
  level integer,
  is_leaf boolean not null default false,
  unique (classification_id, code)
);

create index if not exists node_parent_idx on public.node (classification_id, parent_code);
create index if not exists node_code_idx on public.node (classification_id, code);

create table if not exists public.correspondence (
  id uuid primary key default gen_random_uuid(),
  source_classification_id uuid not null references public.classification (id) on delete cascade,
  source_code text not null,
  source_partial boolean not null default false,
  target_classification_id uuid not null references public.classification (id) on delete cascade,
  target_code text not null,
  target_partial boolean not null default false,
  unique (
    source_classification_id,
    source_code,
    target_classification_id,
    target_code
  )
);

create index if not exists correspondence_source_idx
  on public.correspondence (source_classification_id, source_code);

create index if not exists correspondence_target_idx
  on public.correspondence (target_classification_id, target_code);

alter table public.classification enable row level security;
alter table public.node enable row level security;
alter table public.correspondence enable row level security;

create policy "Allow public read classification"
  on public.classification for select
  to anon, authenticated
  using (true);

create policy "Allow public read node"
  on public.node for select
  to anon, authenticated
  using (true);

create policy "Allow public read correspondence"
  on public.correspondence for select
  to anon, authenticated
  using (true);
