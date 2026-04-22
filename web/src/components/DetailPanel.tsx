import { useMemo } from 'react'
import { SCHEME_BADGE, type SchemeSlug } from '../schemeConfig'
import type { MapEdge, NodeRow } from '../types'

type Props = {
  node: NodeRow | null
  schemeLabel: string
  currentScheme: SchemeSlug
  edges: MapEdge[]
  loading: boolean
}

export function DetailPanel({ node, schemeLabel, currentScheme, edges, loading }: Props) {
  const grouped = useMemo(() => {
    const m = new Map<string, MapEdge[]>()
    for (const r of edges) {
      if (!m.has(r.targetScheme)) m.set(r.targetScheme, [])
      m.get(r.targetScheme)!.push(r)
    }
    for (const arr of m.values()) {
      arr.sort((a, b) => a.targetCode.localeCompare(b.targetCode, undefined, { numeric: true }))
    }
    return m
  }, [edges])

  if (!node) {
    return (
      <div className="detail">
        <p className="detail__placeholder">Select a code in the tree to see official correspondences.</p>
      </div>
    )
  }

  return (
    <div className="detail">
      <header className="detail__head">
        <p className="detail__scheme">{schemeLabel}</p>
        <h2 className="detail__title">{node.label}</h2>
        <p className="detail__meta">
          Code <code>{node.code}</code>
          {node.is_leaf ? ' · Leaf' : ''}
        </p>
      </header>

      <section className="detail__maps">
        <h3 className="detail__h3">Maps to other classifications</h3>
        <p className="detail__legend">
          Some rows are marked <strong>partial</strong> in the official tables: the link is not a
          simple one-to-one match. The badge says which side is partial — the code you selected
          ({SCHEME_BADGE[currentScheme]}) or the linked code (CPC, ISIC, HS, etc.).
        </p>
        {loading && <p>Loading mappings…</p>}
        {!loading && edges.length === 0 && (
          <p className="detail__none">
            No correspondence rows for this code. HS 2022 has no official bridge in this database; HS
            2017, CPC 2.1, and ISIC Rev.4 use the published map tables.
          </p>
        )}
        {!loading &&
          [...grouped.entries()].map(([title, rows]) => (
            <div key={title} className="detail__group">
              <h4 className="detail__h4">{title}</h4>
              <ul className="detail__list">
                {rows.map((r) => (
                  <li key={r.id} className="detail__item">
                    <span className="detail__code">{r.targetCode}</span>
                    <span className="detail__lbl">{r.targetLabel}</span>
                    <span className="detail__badges">
                      {r.selectedPartial && (
                        <span
                          className="badge"
                          title={`Published map: the ${SCHEME_BADGE[r.selectedScheme]} heading you are viewing is only partially covered by this correspondence (not a full class match).`}
                        >
                          {SCHEME_BADGE[r.selectedScheme]} · partial
                        </span>
                      )}
                      {r.mappedPartial && (
                        <span
                          className="badge badge--secondary"
                          title={`Published map: the ${SCHEME_BADGE[r.mappedScheme]} code on this row is only partially covered by this correspondence (not a full class match).`}
                        >
                          {SCHEME_BADGE[r.mappedScheme]} · partial
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
      </section>
    </div>
  )
}
