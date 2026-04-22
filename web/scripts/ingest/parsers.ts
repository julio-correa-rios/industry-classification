import fs from 'node:fs'
import { createRequire } from 'node:module'
import type { WorkBook } from 'xlsx'

/** Node loads `xlsx` as CJS (`xlsx.js`); ESM named imports are unreliable. */
const require = createRequire(import.meta.url)
const xlsx = require('xlsx') as { readFile: (filename: string) => WorkBook; utils: (typeof import('xlsx'))['utils'] }

export type NodeRow = {
  code: string
  label: string
  parent_code: string | null
  level: number | null
  is_leaf: boolean
}

type HsJson = {
  results: Array<{
    id: string
    text: string
    parent: string
    isLeaf: string
    aggrlevel?: number
  }>
}

export function parseHsJson(filePath: string): NodeRow[] {
  const raw = fs.readFileSync(filePath, 'utf8')
  const data = JSON.parse(raw) as HsJson
  const rows: NodeRow[] = []
  for (const r of data.results) {
    const parent =
      r.parent === '#' || r.parent === '' ? null : r.parent === 'ROOT' ? null : r.parent
    rows.push({
      code: r.id,
      label: r.text,
      parent_code: parent,
      level: r.aggrlevel ?? null,
      is_leaf: r.isLeaf === '1',
    })
  }
  return rows
}

/** Strip dots from HS subheading codes for joining with HS JSON ids (e.g. 01.01.21 → 010121). */
export function hsCompactFromDotted(dotted: string): string {
  return dotted.replace(/\./g, '').replace(/\s/g, '')
}

/**
 * ISIC Rev.4 list file: "Code","Description" rows.
 * Parent: 1-letter → null; 2-digit → last seen section letter; 3-digit → first 2; 4-digit → first 3.
 */
export function parseIsicTxt(filePath: string): NodeRow[] {
  const text = fs.readFileSync(filePath, 'utf8')
  const lines = text.split(/\r?\n/).filter(Boolean)
  const out: NodeRow[] = []
  let lastSection: string | null = null

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (i === 0 && line.includes('Code') && line.includes('Description')) continue
    const m = line.match(/^"([^"]*)","(.*)"$/)
    if (!m) continue
    const code = m[1]
    const description = m[2].replace(/""/g, '"')

    let parent_code: string | null = null
    if (code.length === 1 && /^[A-U]$/.test(code)) {
      parent_code = null
      lastSection = code
    } else if (code.length === 2 && /^\d{2}$/.test(code)) {
      parent_code = lastSection
    } else if (code.length === 3 && /^\d{3}$/.test(code)) {
      parent_code = code.slice(0, 2)
    } else if (code.length === 4 && /^\d{4}$/.test(code)) {
      parent_code = code.slice(0, 3)
    } else {
      parent_code = null
    }

    const label = `${code} — ${description}`
    out.push({
      code,
      label,
      parent_code,
      level: null,
      is_leaf: false,
    })
  }

  const byCode = new Map(out.map((n) => [n.code, n]))
  for (const n of out) {
    const children = [...byCode.values()].filter((c) => c.parent_code === n.code)
    n.is_leaf = children.length === 0
  }

  return out
}

/**
 * Variable-length code as in CPC Ver.2.1 (1–5 digits: section → … → subclass). Do not pad.
 */
export function cpcNodeCode(s: string): string {
  const digits = s.replace(/\D/g, '')
  if (!digits) return ''
  return digits.length > 5 ? digits.slice(0, 5) : digits
}

/**
 * 5-digit subclass form for WCO/UN correspondence files. Pad so map keys match published tables.
 */
export function normalizeCpcMapCode(s: string): string {
  const digits = s.replace(/\D/g, '')
  if (!digits) return ''
  return digits.padStart(5, '0').slice(0, 5)
}

/**
 * Read CPC2.1 sheet: labels and canonical hierarchy codes. Last row wins if a code appears twice.
 */
export function parseCpcXlsx(
  filePath: string,
): { labelBy: Map<string, string>; codes: Set<string> } | null {
  if (!fs.existsSync(filePath)) return null
  const wb = xlsx.readFile(filePath)
  const sheetName = wb.SheetNames.includes('CPC2.1') ? 'CPC2.1' : wb.SheetNames[0]!
  const sheet = wb.Sheets[sheetName]!
  if (!sheet) return null
  const rows = xlsx.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' })
  if (rows.length === 0) return null

  const keys = Object.keys(rows[0]!)
  const codeKey =
    keys.find((k) => /^(code|Code|CPC|item)$/i.test(k.trim())) ??
    keys.find((k) => k.toLowerCase().includes('code')) ??
    'Code'
  const titleKey =
    keys.find((k) => /^(title|description|descriptor)/i.test(k.trim())) ??
    keys.find((k) => k.toLowerCase().includes('title') || k.toLowerCase().includes('description')) ??
    'Description'

  const labelBy = new Map<string, string>()
  for (const row of rows) {
    const codeRaw = String(row[codeKey] ?? '').trim()
    if (!codeRaw || codeRaw.toLowerCase() === 'code') continue
    const code = cpcNodeCode(codeRaw)
    if (!code) continue
    const label = String(row[titleKey] ?? code).trim() || code
    labelBy.set(code, `${code} — ${label}`)
  }
  if (labelBy.size === 0) return null
  return { labelBy, codes: new Set(labelBy.keys()) }
}

function sortCpcCodes(codes: string[]): string[] {
  return codes.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
}

/** Map-only (no XLSX): 5-digit codes from correspondence + implicit parents. */
export function buildCpcNodesFromMapCodesOnly(map5: Set<string>): NodeRow[] {
  const all = new Set<string>()
  for (const c of map5) {
    let t: string = c
    for (;;) {
      all.add(t)
      if (t.length <= 1) break
      t = t.slice(0, -1)
    }
  }
  const list = sortCpcCodes([...all])
  const labelRows = list.map((code) => ({
    code,
    label:
      map5.has(code) && code.length === 5
        ? `${code} — CPC (from correspondence)`
        : `${code} — CPC`,
  }))
  return buildCpcNodesFromPrefixes(list, labelRows)
}

/**
 * Full CPC tree from the XLSX when present. Map tables only reference 5-digit subclasses that are
 * already listed in the official CPC2.1 sheet (so we do not merge map-derived parent chains,
 * which could introduce ghost nodes like "00" / "00000" when older logic padded codes).
 */
export function buildCpcNodeTree(
  xlsx: { labelBy: Map<string, string>; codes: Set<string> } | null,
  _map5: Set<string>,
): NodeRow[] {
  if (xlsx && xlsx.codes.size > 0) {
    const list = sortCpcCodes([...xlsx.codes])
    const labelRows = list.map((code) => ({
      code,
      label: xlsx.labelBy.get(code) ?? `${code} — CPC`,
    }))
    return buildCpcNodesFromPrefixes(list, labelRows)
  }
  return buildCpcNodesFromMapCodesOnly(_map5)
}

function buildCpcNodesFromPrefixes(
  codes: string[],
  labelRows: { code: string; label: string }[],
): NodeRow[] {
  const labelMap = new Map(labelRows.map((r) => [r.code, r.label]))
  const set = new Set(codes)
  const nodes: NodeRow[] = []

  for (const code of sortCpcCodes([...set])) {
    let parent: string | null = null
    for (let len = code.length - 1; len >= 1; len--) {
      const pref = code.slice(0, len)
      if (set.has(pref)) {
        parent = pref
        break
      }
    }
    nodes.push({
      code,
      label: labelMap.get(code) ?? `${code} — CPC`,
      parent_code: parent,
      level: null,
      is_leaf: false,
    })
  }

  const byParent = new Map<string | null, string[]>()
  for (const n of nodes) {
    const k = n.parent_code
    if (!byParent.has(k)) byParent.set(k, [])
    byParent.get(k)!.push(n.code)
  }
  for (const n of nodes) {
    const ch = byParent.get(n.code) ?? []
    n.is_leaf = ch.length === 0
  }

  return nodes
}
