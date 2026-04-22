/**
 * Load deterministic classification data into Supabase (service role).
 * Run from web/: npm run ingest
 */

import fs from 'node:fs'

import { config as loadEnv } from 'dotenv'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

import { DATA, REPO_ROOT } from './paths.ts'
import {
  buildCpcNodeTree,
  hsCompactFromDotted,
  normalizeCpcMapCode,
  parseCpcXlsx,
  parseHsJson,
  parseIsicTxt,
  type NodeRow,
} from './parsers.ts'

loadEnv({ path: `${REPO_ROOT}/.env.local` })
loadEnv({ path: `${REPO_ROOT}/web/.env.local` })

const CHUNK = 400

/** Offical table sometimes uses n/a; skip — not an ISIC code in isic_rev_4_node. */
function isValidIsicCodeInMap(isic: string): boolean {
  const t = isic.trim()
  if (!t) return false
  if (/^n\/?a$/i.test(t) || t.toLowerCase() === 'na') return false
  if (t.length === 1) return /^[A-U]$/i.test(t)
  if (t.length >= 2 && t.length <= 4) return /^\d+$/.test(t)
  return false
}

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

/** Map tables FK to cpc_2_1_node; delete maps first, then nodes, so stale codes (e.g. bad 5-digit padding) are removed. */
async function clearCpcData(supabase: SupabaseClient) {
  const del = async (table: string, notNullCol: string) => {
    const { error } = await supabase.from(table).delete().not(notNullCol, 'is', null)
    if (error) throw error
  }
  console.log('  (clearing previous CPC nodes and map rows…)')
  await del('cpc21_hs2017_map', 'cpc_code')
  await del('cpc21_isic_rev4_map', 'cpc_code')
  await del('cpc_2_1_node', 'code')
}

async function upsertNodeTable(supabase: SupabaseClient, table: string, nodes: NodeRow[]) {
  for (let i = 0; i < nodes.length; i += CHUNK) {
    const batch = nodes.slice(i, i + CHUNK).map((n) => ({
      code: n.code,
      label: n.label,
      parent_code: n.parent_code,
      level: n.level,
      is_leaf: n.is_leaf,
    }))
    const { error } = await supabase.from(table).upsert(batch, { onConflict: 'code' })
    if (error) throw error
    process.stdout.write(`  ${table} ${Math.min(i + CHUNK, nodes.length)}/${nodes.length}\r`)
  }
  process.stdout.write('\n')
}

async function ingestCpc21Hs2017Map(supabase: SupabaseClient) {
  const txt = fs.readFileSync(DATA.cpcHs2017, 'utf8')
  const lines = txt.split(/\r?\n/).filter(Boolean)
  const rows: {
    hs_2017_code: string
    cpc_code: string
    hs_partial: boolean
    cpc_partial: boolean
  }[] = []

  for (let i = 1; i < lines.length; i++) {
    const parts = parseCsvRow(lines[i]!)
    if (parts.length < 4) continue
    const hsDotted = parts[0]!.trim()
    const hsPart = parts[1]!.trim() === '1'
    const cpcCode = normalizeCpcMapCode(parts[2]!.trim())
    const cpcPart = parts[3]!.trim() === '1'
    const hsCode = hsCompactFromDotted(hsDotted)
    rows.push({
      hs_2017_code: hsCode,
      cpc_code: cpcCode,
      hs_partial: hsPart,
      cpc_partial: cpcPart,
    })
  }

  for (let i = 0; i < rows.length; i += CHUNK) {
    const batch = rows.slice(i, i + CHUNK)
    const { error } = await supabase.from('cpc21_hs2017_map').upsert(batch, {
      onConflict: 'hs_2017_code,cpc_code',
    })
    if (error) throw error
  }
  console.log(`cpc21_hs2017_map rows: ${rows.length}`)
}

async function ingestCpc21IsicMap(supabase: SupabaseClient) {
  const isicTxt = fs.readFileSync(DATA.cpcIsic, 'utf8')
  const isicLines = isicTxt.split(/\r?\n/).filter(Boolean)
  const rows: {
    cpc_code: string
    isic_code: string
    cpc_partial: boolean
    isic_partial: boolean
  }[] = []

  let skippedInvalidIsic = 0
  for (let i = 1; i < isicLines.length; i++) {
    const parts = parseCsvRow(isicLines[i]!)
    if (parts.length < 4) continue
    const cpcCode = normalizeCpcMapCode(parts[0]!.replaceAll('"', ''))
    const cpcPart = parts[1]!.trim() === '1'
    const isicCode = parts[2]!.replaceAll('"', '').trim()
    const isicPart = parts[3]!.trim() === '1'
    if (!isValidIsicCodeInMap(isicCode)) {
      skippedInvalidIsic++
      continue
    }
    rows.push({
      cpc_code: cpcCode,
      isic_code: isicCode,
      cpc_partial: cpcPart,
      isic_partial: isicPart,
    })
  }
  if (skippedInvalidIsic > 0) {
    console.log(`  (skipped ${skippedInvalidIsic} map rows: ISIC not a real code, e.g. n/a)`)
  }

  for (let i = 0; i < rows.length; i += CHUNK) {
    const batch = rows.slice(i, i + CHUNK)
    const { error } = await supabase.from('cpc21_isic_rev4_map').upsert(batch, {
      onConflict: 'cpc_code,isic_code',
    })
    if (error) throw error
  }
  console.log(`cpc21_isic_rev4_map rows: ${rows.length}`)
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

  console.log('HS 2017…')
  await upsertNodeTable(supabase, 'hs_2017_node', parseHsJson(DATA.hs2017))

  console.log('HS 2022…')
  await upsertNodeTable(supabase, 'hs_2022_node', parseHsJson(DATA.hs2022))

  console.log('ISIC Rev.4…')
  await upsertNodeTable(supabase, 'isic_rev_4_node', parseIsicTxt(DATA.isic4))

  console.log('CPC Ver.2.1…')
  const map5 = new Set<string>()
  const cpcHs = fs.readFileSync(DATA.cpcHs2017, 'utf8').split(/\r?\n/).slice(1)
  for (const line of cpcHs) {
    const p = parseCsvRow(line)
    if (p[2]) map5.add(normalizeCpcMapCode(p[2]!.trim()))
  }
  const cpcIsicLines = fs.readFileSync(DATA.cpcIsic, 'utf8').split(/\r?\n/).slice(1)
  for (const line of cpcIsicLines) {
    const p = parseCsvRow(line)
    if (p[0]) map5.add(normalizeCpcMapCode(p[0]!.replaceAll('"', '')))
  }

  const cpcXlsx = parseCpcXlsx(DATA.cpc21xlsx)
  if (!cpcXlsx) {
    console.warn('  (no CPC XLSX — using prefix tree from correspondence 5-digit codes only)')
  }

  const cpcNodes = buildCpcNodeTree(cpcXlsx, map5)
  await clearCpcData(supabase)
  await upsertNodeTable(supabase, 'cpc_2_1_node', cpcNodes)

  console.log('cpc21_hs2017_map…')
  await ingestCpc21Hs2017Map(supabase)

  console.log('cpc21_isic_rev4_map…')
  await ingestCpc21IsicMap(supabase)

  console.log('Done.')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
