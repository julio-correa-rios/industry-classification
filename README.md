# Industry classification explorer

React + Vite + TypeScript app with **Supabase (Postgres)** storing official hierarchies (**HS 2017**, **HS 2022**, **ISIC Rev.4**, **CPC Ver.2.1**) and deterministic correspondence tables:

- `data/CPC21-HS2017.csv` — CPC 2.1 ↔ HS 2017 (place under `data/` locally; not tracked in git)  
- `CPC2.1_to_ISIC4.txt` (repo root) — CPC 2.1 ↔ ISIC Rev.4  

The **`data/`** directory is **gitignored** so large exports stay on your machine. Copy UNSD (or your own) files into `data/` using the names expected by the ingest script under [`web/scripts/ingest/paths.ts`](web/scripts/ingest/paths.ts).

There is **no** official HS 2017 ↔ HS 2022 bridge in this repo; schemes are listed side by side only.

## Prerequisites

- Node.js 20+  
- A [Supabase](https://supabase.com) project (cloud is fine; local Docker not required)

## 1. Database schema

In the Supabase SQL editor, run migrations **in order** (oldest first):

1. [supabase/migrations/20250421000000_init.sql](supabase/migrations/20250421000000_init.sql) — legacy generic tables (optional if you only use the domain schema below on a fresh project).
2. [supabase/migrations/20250422000000_domain_schema.sql](supabase/migrations/20250422000000_domain_schema.sql) — **authoritative**: drops the legacy tables and creates per-taxonomy node tables (`cpc_2_1_node`, `hs_2017_node`, `hs_2022_node`, `isic_rev_4_node`) with nullable `embedding_label` / `embedding_hierarchy` (`vector(1536)`), plus map tables `cpc21_hs2017_map` and `cpc21_isic_rev4_map`, and **read-only** RLS for `anon` / `authenticated`.

On a **new** project you can run only `20250422000000_domain_schema.sql` if the legacy migration was never applied (it contains `drop table if exists` for the old names).

## 2. Environment variables

### Web app (browser-safe)

Copy [web/.env.example](web/.env.example) to `web/.env.local` and set:

- `VITE_SUPABASE_URL` — Project URL  
- `VITE_SUPABASE_ANON_KEY` — **anon** public key (Settings → API)

### Ingest script (server secret; never commit)

Add to `web/.env.local` **or** a `.env.local` at the repository root:

- `SUPABASE_URL` — same URL as above (optional if you use `VITE_SUPABASE_URL`)  
- `SUPABASE_SERVICE_ROLE_KEY` — **service role** key (bypasses RLS for seeding)

The ingest script never runs in the browser; keep the service role key out of git.

## 3. Seed data

From the repository root, with data files in place (`HS2017.json`, `ISIC_REV_4.txt`, `data/HS2022.json`, `data/CPC21-HS2017.csv`, optional `data/CPC_Ver_2.1_Exp_Notes_Updated_3Apr2025.xlsx`, and `CPC2.1_to_ISIC4.txt` at root):

From the **repository root** (after `npm install` inside `web/` once):

```bash
cd web && npm install && cd ..
npm run ingest
```

Or only from `web/`: `cd web && npm run ingest`

If `data/CPC_Ver_2.1_Exp_Notes_Updated_3Apr2025.xlsx` is present (sheet `CPC2.1` is used when parsing), CPC labels are taken from it; otherwise CPC nodes are built from correspondence codes with a prefix tree and generic labels.

## 4. Run the UI

```bash
cd web
npm run dev
```

Open the URL Vite prints (usually `http://localhost:5173`). Use the scheme dropdown and tree on the left; the detail panel lists **mapped codes** in other classifications, with **partial** flags where the source file marks them.

URL query parameters `?scheme=hs_2017&code=010121` (example) reflect the current selection for sharing.

## Project layout

| Path | Purpose |
|------|---------|
| `web/` | Vite + React application |
| `web/scripts/ingest/` | Node ingest pipeline (`npm run ingest`) |
| `supabase/migrations/` | SQL for Supabase |
| `web/src/schemeConfig.ts` | Scheme → Supabase table names for the UI |

## Later: semantic search

Each `*_node` table already has two nullable **pgvector** columns (`embedding_label`, `embedding_hierarchy`, 1536 dims) for future backfill; the UI does not use them yet.
