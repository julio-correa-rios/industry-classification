import { useCallback, useEffect, useMemo, useState } from 'react'
import { cpcMapCpcKeyForQuery } from '../lib/cpcMapQuery'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import { SCHEME_ORDER, SCHEMES, type SchemeSlug, isSchemeSlug } from '../schemeConfig'
import type { MapEdge, NodeRow, SchemeOption } from '../types'
import { TreePanel } from './TreePanel'
import { DetailPanel } from './DetailPanel'

function readUrl(): { scheme: string | null; code: string | null } {
  const q = new URLSearchParams(window.location.search)
  return { scheme: q.get('scheme'), code: q.get('code') }
}

function writeUrl(scheme: string, code: string) {
  const u = new URL(window.location.href)
  u.searchParams.set('scheme', scheme)
  u.searchParams.set('code', code)
  window.history.replaceState({}, '', u)
}

function schemeRank(slug: string): number {
  const i = SCHEME_ORDER.indexOf(slug as SchemeSlug)
  return i === -1 ? 999 : i
}

/** PostgREST often caps at 1000 rows; .limit(100000) does not override. Page until all rows load. */
async function fetchAllNodeRows(table: string): Promise<{ rows: NodeRow[]; error: string | null }> {
  if (!supabase) return { rows: [], error: null }
  const rows: NodeRow[] = []
  const pageSize = 1000
  let from = 0
  for (;;) {
    const { data, error } = await supabase
      .from(table)
      .select('id, code, label, parent_code, level, is_leaf')
      .order('code')
      .range(from, from + pageSize - 1)
    if (error) {
      return { rows, error: error.message }
    }
    const batch = (data ?? []) as NodeRow[]
    rows.push(...batch)
    if (batch.length < pageSize) break
    from += pageSize
  }
  return { rows, error: null }
}

async function loadLabelsForCodes(
  table: string,
  codes: string[],
): Promise<Map<string, string>> {
  if (!supabase) return new Map()
  const out = new Map<string, string>()
  const uniq = [...new Set(codes)]
  for (let i = 0; i < uniq.length; i += 500) {
    const chunk = uniq.slice(i, i + 500)
    const { data, error } = await supabase.from(table).select('code, label').in('code', chunk)
    if (error) continue
    for (const row of (data ?? []) as { code: string; label: string }[]) {
      out.set(row.code, row.label)
    }
  }
  return out
}

export function Explorer() {
  const [slug, setSlug] = useState<SchemeSlug>(SCHEME_ORDER[0])
  const [nodes, setNodes] = useState<NodeRow[]>([])
  const [selected, setSelected] = useState<NodeRow | null>(null)
  const [edges, setEdges] = useState<MapEdge[]>([])
  const [filter, setFilter] = useState('')
  const [loading, setLoading] = useState(() => Boolean(isSupabaseConfigured()))
  const [error, setError] = useState<string | null>(null)
  const [mapsLoading, setMapsLoading] = useState(false)

  const schemeList: SchemeOption[] = useMemo(
    () => SCHEME_ORDER.map((s) => ({ slug: s, label: SCHEMES[s].label, version: SCHEMES[s].version })),
    [],
  )

  const sortedSchemes = useMemo(
    () => [...schemeList].sort((a, b) => schemeRank(a.slug) - schemeRank(b.slug)),
    [schemeList],
  )

  const schemeLabel = useMemo(
    () => `${SCHEMES[slug].label} ${SCHEMES[slug].version}`,
    [slug],
  )

  const nodeTable = SCHEMES[slug].nodeTable

  const loadNodesForSlug = useCallback(async (s: SchemeSlug) => {
    if (!supabase) return
    setLoading(true)
    setError(null)
    const t = SCHEMES[s].nodeTable
    const { rows, error: err } = await fetchAllNodeRows(t)
    setLoading(false)
    if (err) {
      setError(err)
      return
    }
    setNodes(rows)
  }, [])

  const fetchMapEdges = useCallback(async (s: SchemeSlug, code: string): Promise<MapEdge[]> => {
    if (!supabase) return []
    if (s === 'hs_2022') return []

    if (s === 'hs_2017') {
      const { data, error } = await supabase
        .from('cpc21_hs2017_map')
        .select('hs_2017_code, cpc_code, hs_partial, cpc_partial')
        .eq('hs_2017_code', code)
      if (error) return []
      const rows = (data ?? []) as {
        hs_2017_code: string
        cpc_code: string
        hs_partial: boolean
        cpc_partial: boolean
      }[]
      const cpcCodes = rows.map((r) => r.cpc_code)
      const labels = await loadLabelsForCodes('cpc_2_1_node', cpcCodes)
      return rows.map((r) => ({
        id: `hscpc-${r.hs_2017_code}-${r.cpc_code}`,
        targetScheme: `${SCHEMES.cpc_2_1.label} (${SCHEMES.cpc_2_1.version})`,
        targetCode: r.cpc_code,
        targetLabel: labels.get(r.cpc_code) ?? r.cpc_code,
        selectedPartial: r.hs_partial,
        mappedPartial: r.cpc_partial,
        selectedScheme: 'hs_2017',
        mappedScheme: 'cpc_2_1',
      }))
    }

    if (s === 'cpc_2_1') {
      const cpcKey = cpcMapCpcKeyForQuery(code)
      const cpcHsq = (() => {
        let q = supabase
          .from('cpc21_hs2017_map')
          .select('hs_2017_code, cpc_code, hs_partial, cpc_partial')
        if (cpcKey.kind === 'exact') {
          q = q.eq('cpc_code', cpcKey.value)
        } else {
          q = q.like('cpc_code', `${cpcKey.value}%`).limit(20_000)
        }
        return q
      })()
      const cpcIsicq = (() => {
        let q = supabase
          .from('cpc21_isic_rev4_map')
          .select('cpc_code, isic_code, cpc_partial, isic_partial')
        if (cpcKey.kind === 'exact') {
          q = q.eq('cpc_code', cpcKey.value)
        } else {
          q = q.like('cpc_code', `${cpcKey.value}%`).limit(20_000)
        }
        return q
      })()

      const out: MapEdge[] = []
      const { data: hsm, error: eh } = await cpcHsq
      if (eh && import.meta.env.DEV) {
        // eslint-disable-next-line no-console
        console.warn('cpc21_hs2017_map', eh)
      }
      if (!eh && hsm) {
        const hrows = hsm as {
          hs_2017_code: string
          cpc_code: string
          hs_partial: boolean
          cpc_partial: boolean
        }[]
        const hsCodes = hrows.map((r) => r.hs_2017_code)
        const hLabels = await loadLabelsForCodes('hs_2017_node', hsCodes)
        for (const r of hrows) {
          out.push({
            id: `cpchs-${r.cpc_code}-${r.hs_2017_code}`,
            targetScheme: `${SCHEMES.hs_2017.label} (${SCHEMES.hs_2017.version})`,
            targetCode: r.hs_2017_code,
            targetLabel: hLabels.get(r.hs_2017_code) ?? r.hs_2017_code,
            selectedPartial: r.cpc_partial,
            mappedPartial: r.hs_partial,
            selectedScheme: 'cpc_2_1',
            mappedScheme: 'hs_2017',
          })
        }
      }
      const { data: ism, error: ei } = await cpcIsicq
      if (ei) {
        if (import.meta.env.DEV) {
          // eslint-disable-next-line no-console
          console.warn('cpc21_isic_rev4_map', ei)
        }
      }
      if (!ei && ism) {
        const irows = ism as {
          cpc_code: string
          isic_code: string
          cpc_partial: boolean
          isic_partial: boolean
        }[]
        const isicCodes = irows.map((r) => r.isic_code)
        const iLabels = await loadLabelsForCodes('isic_rev_4_node', isicCodes)
        for (const r of irows) {
          out.push({
            id: `cpcic-${r.cpc_code}-${r.isic_code}`,
            targetScheme: `${SCHEMES.isic_4.label} (${SCHEMES.isic_4.version})`,
            targetCode: r.isic_code,
            targetLabel: iLabels.get(r.isic_code) ?? r.isic_code,
            selectedPartial: r.cpc_partial,
            mappedPartial: r.isic_partial,
            selectedScheme: 'cpc_2_1',
            mappedScheme: 'isic_4',
          })
        }
      }
      return out
    }

    if (s === 'isic_4') {
      const { data, error } = await supabase
        .from('cpc21_isic_rev4_map')
        .select('cpc_code, isic_code, cpc_partial, isic_partial')
        .eq('isic_code', code)
      if (error) return []
      const rows = (data ?? []) as {
        cpc_code: string
        isic_code: string
        cpc_partial: boolean
        isic_partial: boolean
      }[]
      const cpcCodes = rows.map((r) => r.cpc_code)
      const labels = await loadLabelsForCodes('cpc_2_1_node', cpcCodes)
      return rows.map((r) => ({
        id: `isiccpc-${r.isic_code}-${r.cpc_code}`,
        targetScheme: `${SCHEMES.cpc_2_1.label} (${SCHEMES.cpc_2_1.version})`,
        targetCode: r.cpc_code,
        targetLabel: labels.get(r.cpc_code) ?? r.cpc_code,
        selectedPartial: r.isic_partial,
        mappedPartial: r.cpc_partial,
        selectedScheme: 'isic_4',
        mappedScheme: 'cpc_2_1',
      }))
    }

    return []
  }, [])

  useEffect(() => {
    if (!isSupabaseConfigured() || !supabase) {
      return
    }
    void (async () => {
      try {
        const first = SCHEME_ORDER[0]
        const url = readUrl()
        const startSlug: SchemeSlug =
          url.scheme && isSchemeSlug(url.scheme) ? url.scheme : first
        setSlug(startSlug)

        setLoading(true)
        setError(null)
        const t = SCHEMES[startSlug].nodeTable
        const { rows: nds, error: en } = await fetchAllNodeRows(t)
        setLoading(false)
        if (en) {
          setError(
            en.includes('relation') || en.includes('does not exist')
              ? 'Database tables not found. Apply supabase/migrations in order, then run npm run ingest.'
              : en,
          )
          return
        }
        setNodes(nds)

        if (url.code) {
          const { data: n } = await supabase
            .from(t)
            .select('*')
            .eq('code', url.code)
            .maybeSingle()
          if (n) setSelected(n as NodeRow)
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
        setLoading(false)
      }
    })()
  }, [])

  useEffect(() => {
    if (!selected || !supabase) {
      return
    }
    void (async () => {
      setMapsLoading(true)
      const list = await fetchMapEdges(slug, selected.code)
      setEdges(list)
      setMapsLoading(false)
    })()
  }, [selected, slug, fetchMapEdges])

  const onSelectScheme = async (next: string) => {
    if (!isSchemeSlug(next)) return
    setSlug(next)
    setSelected(null)
    setEdges([])
    writeUrl(next, '')
    await loadNodesForSlug(next)
  }

  const onSelectNode = (node: NodeRow) => {
    setSelected(node)
    writeUrl(slug, node.code)
  }

  if (!isSupabaseConfigured() || !supabase) {
    const hasUrl = Boolean(import.meta.env.VITE_SUPABASE_URL)
    const hasAnon = Boolean(import.meta.env.VITE_SUPABASE_ANON_KEY)
    return (
      <div className="explorer">
        <section className="explorer__notice">
          <h1>Industry classification explorer</h1>
          <p>
            Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> (anon public
            key) in <code>web/.env.local</code> or in a <code>.env.local</code> at the repository
            root (same folder as the top-level <code>package.json</code>). Copy from{' '}
            <code>web/.env.example</code> if needed.
          </p>
          {import.meta.env.DEV && (
            <p className="explorer__envhint">
              Dev check: URL set: {hasUrl ? 'yes' : 'no'} — anon key set: {hasAnon ? 'yes' : 'no'}.
              After changing env files, stop the dev server (Ctrl+C) and run{' '}
              <code>npm run dev</code> again.
            </p>
          )}
        </section>
      </div>
    )
  }

  return (
    <div className="explorer">
      <aside className="explorer__aside">
        <header className="explorer__header">
          <h1 className="explorer__title">Classifications</h1>
          <label className="explorer__label">
            Scheme
            <select
              value={slug}
              onChange={(e) => void onSelectScheme(e.target.value)}
              disabled={loading}
            >
              {sortedSchemes.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.label} {c.version}
                </option>
              ))}
            </select>
          </label>
          <label className="explorer__label">
            Filter
            <input
              type="search"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Code or label…"
              autoComplete="off"
            />
          </label>
        </header>
        {error && <p className="explorer__error">{error}</p>}
        <TreePanel
          key={nodeTable}
          nodes={nodes}
          selectedCode={selected?.code ?? null}
          onSelect={onSelectNode}
          filter={filter}
          loading={loading}
        />
      </aside>
      <main className="explorer__main">
        <DetailPanel
          node={selected}
          schemeLabel={schemeLabel}
          currentScheme={slug}
          edges={selected ? edges : []}
          loading={Boolean(selected && mapsLoading)}
        />
      </main>
    </div>
  )
}
