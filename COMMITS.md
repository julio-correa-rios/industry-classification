# Suggested first commits (atomic)

Run from the repo root (`Industry-classification/`). The **`data/`** folder is gitignored; do not commit it.

1. **Ignore rules**
   ```bash
   git add .gitignore
   git commit -m "chore: add gitignore"
   ```

2. **Database schema**
   ```bash
   git add supabase/migrations/
   git commit -m "feat(db): add Supabase classification tables and RLS"
   ```

3. **Web app** (includes Vite UI and `web/scripts/` ingest)
   ```bash
   git add web/
   git commit -m "feat(web): add classification explorer and ingest script"
   ```

4. **Root-level source files** (not under `data/`)
   ```bash
   git add HS2017.json ISIC_REV_4.txt CPC2.1_to_ISIC4.txt
   git commit -m "data: add HS 2017, ISIC Rev.4, and CPC–ISIC correspondence"
   ```

5. **Docs**
   ```bash
   git add README.md COMMITS.md
   git commit -m "docs: add setup instructions and commit notes"
   ```

**Before ingest:** create `data/` locally and add `HS2022.json`, `CPC21-HS2017.csv`, and optional CPC Excel; see README.

```bash
git log --oneline
```
