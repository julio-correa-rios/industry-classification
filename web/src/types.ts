import type { SchemeSlug } from './schemeConfig'

export type NodeRow = {
  id: string
  code: string
  label: string
  parent_code: string | null
  level: number | null
  is_leaf: boolean
}

/** One edge shown in the detail panel (from official map tables + label lookup). */
export type MapEdge = {
  id: string
  targetScheme: string
  targetCode: string
  targetLabel: string
  /** Official map marks this code’s side of the link as a partial match. */
  selectedPartial: boolean
  /** Official map marks the linked code’s side as a partial match. */
  mappedPartial: boolean
  /** The scheme of the row you’re looking at in the tree (for badge text). */
  selectedScheme: SchemeSlug
  /** The scheme of the code in this row (the “other” column in the table). */
  mappedScheme: SchemeSlug
}

export type SchemeOption = { slug: string; label: string; version: string }
