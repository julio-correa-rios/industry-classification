export type ClassificationRow = {
  id: string
  slug: string
  label: string
  version: string
}

export type NodeRow = {
  id: string
  classification_id: string
  code: string
  label: string
  parent_code: string | null
  level: number | null
  is_leaf: boolean
}

export type CorrespondenceRow = {
  id: string
  source_classification_id: string
  source_code: string
  source_partial: boolean
  target_classification_id: string
  target_code: string
  target_partial: boolean
}
