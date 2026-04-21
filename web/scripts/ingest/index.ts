/**
 * Load deterministic classification data into Supabase (service role).
 * Run from web/: npm run ingest
 * Env: SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY in web/.env.local or repo .env.local
 */

import fs from 'node:fs'

import { config as loadEnv } from 'dotenv'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

import { DATA, REPO_ROOT } from './paths.ts'
import {
  buildCpcNodesFromCodes,
  hsCompactFromDotted,
  normalizeCpcCode,
  parseCpcXlsx,
  parseHsJson,
  parseIsicTxt,
  type NodeRow,
} from './parsers.ts'

loadEnv({ path: `${REPO_ROOT}/.env.local` })
loadEnv({ path: `${REPO_ROOT}/web/.env.local` })

const CHUNK = 400

function parseCsvRow(line: string): string[] {
  const out: string[] = []
  let cur = ''
  let inQ = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!
    if (c === '"') {
      inQ = !inQ
      continue
    }
    if (c === ',' && !inQ) {
      out.push(cur)
      cur = ''
      continue
    }
    cur += c
  }
  out.push(cur)
  return out
}

async function upsertClassifications(supabase: SupabaseClient): Promise<Map<string, string>> {
  const rows = [
    { slug: 'hs_2017', label: 'Harmonized System (HS)', version: '2017' },
    { slug: 'hs_2022', label: 'Harmonized System (HS)', version: '2022' },
    { slug: 'isic_4', label: 'International Standard Industrial Classification', version: 'Rev.4' },
    { slug: 'cpc_2_1', label: 'Central Product Classification', version: '2.1' },
  ]
  const { error } = await supabase.from('classification').upsert(rows, {
    onConflict: 'slug',
    ignoreDuplicates: false,
  })
  if (error) throw error

  const { data, error: selErr } = await supabase.from('classification').select('id, slug')
  if (selErr) throw selErr
  const map = new Map<string, string>()
  for (const r of data ?? []) map.set(r.slug, r.id)
  return map
}

async function upsertNodes(
  supabase: SupabaseClient,
  classificationId: string,
  nodes: NodeRow[],
) {
  for (let i = 0; i < nodes.length; i += CHUNK) {
    const batch = nodes.slice(i, i + CHUNK).map((n) => ({
      classification_id: classificationId,
      code: n.code,
      label: n.label,
      parent_code: n.parent_code,
      level: n.level,
      is_leaf: n.is_leaf,
    }))
    const { error } = await supabase.from('node').upsert(batch, {
      onConflict: 'classification_id,code',
    })
    if (error) throw error
    process.stdout.write(`  nodes ${Math.min(i + CHUNK, nodes.length)}/${nodes.length}\r`)
  }
  process.stdout.write('\n')
}

async function ingestCorrespondence(supabase: SupabaseClient, bySlug: Map<string, string>) {
  const cpc = bySlug.get('cpc_2_1')!
  const hs2017 = bySlug.get('hs_2017')!
  const isic = bySlug.get('isic_4')!

  const cpcHsPath = DATA.cpcHs2017
  const txt = fs.readFileSync(cpcHsPath, 'utf8')
  const lines = txt.split(/\r?\n/).filter(Boolean)
  const rows: {
    source_classification_id: string
    source_code: string
    source_partial: boolean
    target_classification_id: string
    target_code: string
    target_partial: boolean
  }[] = []

  for (let i = 1; i < lines.length; i++) {
    const parts = parseCsvRow(lines[i]!)
    if (parts.length < 4) continue
    const hsDotted = parts[0]!.trim()
    const hsPart = parts[1]!.trim() === '1'
    const cpcCode = parts[2]!.trim().padStart(5, '0')
    const cpcPart = parts[3]!.trim() === '1'
    const hsCode = hsCompactFromDotted(hsDotted)
    rows.push({
      source_classification_id: hs2017,
      source_code: hsCode,
      source_partial: hsPart,
      target_classification_id: cpc,
      target_code: cpcCode,
      target_partial: cpcPart,
    })
    rows.push({
      source_classification_id: cpc,
      source_code: cpcCode,
      source_partial: cpcPart,
      target_classification_id: hs2017,
      target_code: hsCode,
      target_partial: hsPart,
    })
  }

  for (let i = 0; i < rows.length; i += CHUNK) {
    const batch = rows.slice(i, i + CHUNK)
    const { error } = await supabase.from('correspondence').upsert(batch, {
      onConflict:
        'source_classification_id,source_code,target_classification_id,target_code',
    })
    if (error) throw error
  }
  console.log(`CPC ↔ HS2017 correspondence rows (directed pairs): ${rows.length}`)

  const isicTxt = fs.readFileSync(DATA.cpcIsic, 'utf8')
  const isicLines = isicTxt.split(/\r?\n/).filter(Boolean)
  const rows2: typeof rows = []
  for (let i = 1; i < isicLines.length; i++) {
    const parts = parseCsvRow(isicLines[i]!)
    if (parts.length < 4) continue
    const cpcCode = parts[0]!.replaceAll('"', '').trim().padStart(5, '0')
    const cpcPart = parts[1]!.trim() === '1'
    const isicCode = parts[2]!.replaceAll('"', '').trim()
    const isicPart = parts[3]!.trim() === '1'
    rows2.push({
      source_classification_id: cpc,
      source_code: cpcCode,
      source_partial: cpcPart,
      target_classification_id: isic,
      target_code: isicCode,
      target_partial: isicPart,
    })
    rows2.push({
      source_classification_id: isic,
      source_code: isicCode,
      source_partial: isicPart,
      target_classification_id: cpc,
      target_code: cpcCode,
      target_partial: cpcPart,
    })
  }
  for (let i = 0; i < rows2.length; i += CHUNK) {
    const batch = rows2.slice(i, i + CHUNK)
    const { error } = await supabase.from('correspondence').upsert(batch, {
      onConflict:
        'source_classification_id,source_code,target_classification_id,target_code',
    })
    if (error) throw error
  }
  console.log(`CPC ↔ ISIC Rev.4 correspondence rows (directed pairs): ${rows2.length}`)
}

async function main() {
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    console.error(
      'Missing SUPABASE_URL (or VITE_SUPABASE_URL) or SUPABASE_SERVICE_ROLE_KEY in .env.local',
    )
    process.exit(1)
  }

  const supabase = createClient(url, key, { auth: { persistSession: false } })

  console.log('Upsert classifications…')
  const bySlug = await upsertClassifications(supabase)

  console.log('HS 2017…')
  await upsertNodes(supabase, bySlug.get('hs_2017')!, parseHsJson(DATA.hs2017))

  console.log('HS 2022…')
  await upsertNodes(supabase, bySlug.get('hs_2022')!, parseHsJson(DATA.hs2022))

  console.log('ISIC Rev.4…')
  await upsertNodes(supabase, bySlug.get('isic_4')!, parseIsicTxt(DATA.isic4))

  console.log('CPC Ver.2.1…')
  const mapCpc = new Set<string>()
  const cpcHs = fs.readFileSync(DATA.cpcHs2017, 'utf8').split(/\r?\n/).slice(1)
  for (const line of cpcHs) {
    const p = parseCsvRow(line)
    if (p[2]) mapCpc.add(normalizeCpcCode(p[2]!.trim()))
  }
  const cpcIsicLines = fs.readFileSync(DATA.cpcIsic, 'utf8').split(/\r?\n/).slice(1)
  for (const line of cpcIsicLines) {
    const p = parseCsvRow(line)
    if (p[0]) mapCpc.add(normalizeCpcCode(p[0]!.replaceAll('"', '')))
  }

  const fromXlsx = parseCpcXlsx(DATA.cpc21xlsx)
  const labelByCode = new Map<string, string>()
  if (fromXlsx?.length) {
    for (const n of fromXlsx) {
      mapCpc.add(n.code)
      labelByCode.set(n.code, n.label)
    }
  } else {
    console.warn(
      '  (no CPC XLSX — using prefix tree built from correspondence codes only)',
    )
  }

  const cpcNodes = buildCpcNodesFromCodes(mapCpc)
  for (const n of cpcNodes) {
    const lb = labelByCode.get(n.code)
    if (lb) n.label = lb
  }
  await upsertNodes(supabase, bySlug.get('cpc_2_1')!, cpcNodes)

  console.log('Correspondence tables…')
  await ingestCorrespondence(supabase, bySlug)

  console.log('Done.')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
