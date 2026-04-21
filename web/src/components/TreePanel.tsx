import { useEffect, useMemo, useState } from 'react'
import type { NodeRow } from '../types'

type Props = {
  nodes: NodeRow[]
  selectedCode: string | null
  onSelect: (n: NodeRow) => void
  filter: string
  loading: boolean
}

function buildChildrenMap(nodes: NodeRow[]): Map<string | null, NodeRow[]> {
  const m = new Map<string | null, NodeRow[]>()
  for (const n of nodes) {
    const p = n.parent_code
    if (!m.has(p)) m.set(p, [])
    m.get(p)!.push(n)
  }
  for (const arr of m.values()) {
    arr.sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
  }
  return m
}

function Row({
  node,
  depth,
  childrenMap,
  expanded,
  toggle,
  selectedCode,
  onSelect,
}: {
  node: NodeRow
  depth: number
  childrenMap: Map<string | null, NodeRow[]>
  expanded: Set<string>
  toggle: (code: string) => void
  selectedCode: string | null
  onSelect: (n: NodeRow) => void
}) {
  const kids = childrenMap.get(node.code) ?? []
  const isOpen = expanded.has(node.code)
  const isSel = selectedCode === node.code

  return (
    <li>
      <div
        className={`tree__row ${isSel ? 'tree__row--selected' : ''}`}
        style={{ paddingLeft: `${8 + depth * 14}px` }}
      >
        {kids.length > 0 ? (
          <button
            type="button"
            className="tree__toggle"
            onClick={() => toggle(node.code)}
            aria-expanded={isOpen}
            aria-label={isOpen ? 'Collapse' : 'Expand'}
          >
            {isOpen ? '−' : '+'}
          </button>
        ) : (
          <span className="tree__toggle tree__toggle--spacer" />
        )}
        <button type="button" className="tree__label" onClick={() => onSelect(node)}>
          {node.label}
        </button>
      </div>
      {isOpen && kids.length > 0 && (
        <ul className="tree__list">
          {kids.map((ch) => (
            <Row
              key={ch.code}
              node={ch}
              depth={depth + 1}
              childrenMap={childrenMap}
              expanded={expanded}
              toggle={toggle}
              selectedCode={selectedCode}
              onSelect={onSelect}
            />
          ))}
        </ul>
      )}
    </li>
  )
}

export function TreePanel({ nodes, selectedCode, onSelect, filter, loading }: Props) {
  const filteredNodes = useMemo(() => {
    const f = filter.trim().toLowerCase()
    if (!f) return nodes
    const matched = nodes.filter(
      (n) => n.code.toLowerCase().includes(f) || n.label.toLowerCase().includes(f),
    )
    const include = new Set(matched.map((n) => n.code))
    for (const n of matched) {
      let p: string | null | undefined = n.parent_code
      while (p) {
        include.add(p)
        p = nodes.find((x) => x.code === p)?.parent_code ?? null
      }
    }
    return nodes.filter((n) => include.has(n.code))
  }, [nodes, filter])

  const childrenMap = useMemo(() => buildChildrenMap(filteredNodes), [filteredNodes])

  const roots = useMemo(() => {
    const r = childrenMap.get(null) ?? childrenMap.get('TOTAL')
    return r ?? []
  }, [childrenMap])

  const [expanded, setExpanded] = useState<Set<string>>(new Set())

  const filtering = Boolean(filter.trim())

  /* Expand all branches while filtering so matches stay visible. */
  /* eslint-disable react-hooks/set-state-in-effect -- sync expand set to filtered subtree */
  useEffect(() => {
    if (!filtering) return
    const open = new Set<string>()
    for (const n of filteredNodes) {
      if ((childrenMap.get(n.code) ?? []).length > 0) open.add(n.code)
    }
    setExpanded(open)
  }, [filtering, filteredNodes, childrenMap])
  /* eslint-enable react-hooks/set-state-in-effect */

  const toggle = (code: string) => {
    setExpanded((prev) => {
      const n = new Set(prev)
      if (n.has(code)) n.delete(code)
      else n.add(code)
      return n
    })
  }

  if (loading) {
    return <p className="tree__loading">Loading tree…</p>
  }

  if (!roots.length) {
    return <p className="tree__empty">No nodes. Run ingest after migration.</p>
  }

  return (
    <nav className="tree" aria-label="Classification hierarchy">
      <ul className="tree__list tree__list--root">
        {roots.map((n) => (
          <Row
            key={n.code}
            node={n}
            depth={0}
            childrenMap={childrenMap}
            expanded={expanded}
            toggle={toggle}
            selectedCode={selectedCode}
            onSelect={onSelect}
          />
        ))}
      </ul>
    </nav>
  )
}
