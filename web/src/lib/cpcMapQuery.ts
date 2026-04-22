/**
 * Official map tables store CPC as 5 digit strings (WCO/ISIC format). The node tree uses
 * variable-length 1–5 digit codes. Match map rows: exact 5-char key for a subclass node, or
 * prefix (section/group/…) for all 5-digit subclasses under that code.
 */
export function cpcDigitsOnly(code: string): string {
  return code.replace(/\D/g, '')
}

/** Same 5-char form as ingest uses for cpc21_*_map.cpc_code. */
export function normalizeCpcMapCode(digits: string): string {
  if (!digits) return ''
  return digits.padStart(5, '0').slice(0, 5)
}

export type CpcMapCpcKey = { kind: 'exact'; value: string } | { kind: 'prefix'; value: string }

/**
 * How to look up cpc21_*_map rows for a node from `cpc_2_1_node`.
 * Use prefix match (LIKE) for 1–4 digit codes so 5-digit map rows (the only level published) are found.
 */
export function cpcMapCpcKeyForQuery(nodeCpcCode: string): CpcMapCpcKey {
  const d = cpcDigitsOnly(nodeCpcCode)
  if (!d) {
    return { kind: 'exact', value: nodeCpcCode }
  }
  if (d.length >= 5) {
    return { kind: 'exact', value: normalizeCpcMapCode(d) }
  }
  return { kind: 'prefix', value: d }
}
