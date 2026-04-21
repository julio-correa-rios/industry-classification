import { useMemo } from 'react'
import type { ClassificationRow, CorrespondenceRow, NodeRow } from '../types'

type Props = {
  node: NodeRow | null
  schemeLabel: string
  correspondence: CorrespondenceRow[]
  targetLabels: Map<string, string>
  targetsMeta: Map<string, ClassificationRow>
  loading: boolean
}

export function DetailPanel({
  node,
  schemeLabel,
  correspondence,
  targetLabels,
  targetsMeta,
  loading,
}: Props) {
  const grouped = useMemo(() => {
    const m = new Map<string, CorrespondenceRow[]>()
    for (const r of correspondence) {
      if (!m.has(r.target_classification_id)) m.set(r.target_classification_id, [])
      m.get(r.target_classification_id)!.push(r)
    }
    for (const arr of m.values()) {
      arr.sort((a, b) => a.target_code.localeCompare(b.target_code, undefined, { numeric: true }))
    }
    return m
  }, [correspondence])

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
        {loading && <p>Loading mappings…</p>}
        {!loading && correspondence.length === 0 && (
          <p className="detail__none">
            No correspondence rows for this code in the loaded tables (CPC 2.1 ↔ HS 2017; CPC 2.1 ↔ ISIC Rev.4).
          </p>
        )}
        {!loading &&
          [...grouped.entries()].map(([classId, rows]) => {
            const meta = targetsMeta.get(classId)
            const title = meta ? `${meta.label} (${meta.version})` : classId
            return (
              <div key={classId} className="detail__group">
                <h4 className="detail__h4">{title}</h4>
                <ul className="detail__list">
                  {rows.map((r) => {
                    const label =
                      targetLabels.get(`${r.target_classification_id}:${r.target_code}`) ??
                      r.target_code
                    return (
                      <li key={r.id} className="detail__item">
                        <span className="detail__code">{r.target_code}</span>
                        <span className="detail__lbl">{label}</span>
                        <span className="detail__badges">
                          {r.source_partial && (
                            <span className="badge" title="Partial at source">
                              source partial
                            </span>
                          )}
                          {r.target_partial && (
                            <span className="badge" title="Partial at target">
                              target partial
                            </span>
                          )}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })}
      </section>
    </div>
  )
}
