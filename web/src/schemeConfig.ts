export const SCHEME_ORDER = ['hs_2017', 'hs_2022', 'isic_4', 'cpc_2_1'] as const

export type SchemeSlug = (typeof SCHEME_ORDER)[number]

export const SCHEMES: Record<
  SchemeSlug,
  { nodeTable: string; label: string; version: string }
> = {
  hs_2017: { nodeTable: 'hs_2017_node', label: 'Harmonized System (HS)', version: '2017' },
  hs_2022: { nodeTable: 'hs_2022_node', label: 'Harmonized System (HS)', version: '2022' },
  isic_4: {
    nodeTable: 'isic_rev_4_node',
    label: 'International Standard Industrial Classification',
    version: 'Rev.4',
  },
  cpc_2_1: { nodeTable: 'cpc_2_1_node', label: 'Central Product Classification', version: '2.1' },
}

/** Short names for “partial” badges (links are between two systems). */
export const SCHEME_BADGE: Record<SchemeSlug, string> = {
  hs_2017: 'HS 2017',
  hs_2022: 'HS 2022',
  isic_4: 'ISIC',
  cpc_2_1: 'CPC 2.1',
}

export function isSchemeSlug(s: string): s is SchemeSlug {
  return (SCHEME_ORDER as readonly string[]).includes(s)
}
