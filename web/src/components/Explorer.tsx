import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import type { ClassificationRow, CorrespondenceRow, NodeRow } from '../types'
import { TreePanel } from './TreePanel'
import { DetailPanel } from './DetailPanel'

const SCHEME_ORDER = ['hs_2017', 'hs_2022', 'isic_4', 'cpc_2_1'] as const

function schemeRank(slug: string): number {
  const i = SCHEME_ORDER.indexOf(slug as (typeof SCHEME_ORDER)[number])
  return i === -1 ? 999 : i
}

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

export function Explorer() {
  const [classifications, setClassifications] = useState<ClassificationRow[]>([])
  const [slug, setSlug] = useState<string>(SCHEME_ORDER[0])
  const [nodes, setNodes] = useState<NodeRow[]>([])
  const [selected, setSelected] = useState<NodeRow | null>(null)
  const [corr, setCorr] = useState<CorrespondenceRow[]>([])
  const [targetClassById, setTargetClassById] = useState<Map<string, ClassificationRow>>(new Map())
  const [targetLabels, setTargetLabels] = useState<Map<string, string>>(new Map())
  const [filter, setFilter] = useState('')
  const [loading, setLoading] = useState(() => Boolean(isSupabaseConfigured()))
  const [error, setError] = useState<string | null>(null)
  const [mapsLoading, setMapsLoading] = useState(false)

  const classification = useMemo(
    () => classifications.find((c) => c.slug === slug) ?? null,
    [classifications, slug],
  )

  const sortedClassifications = useMemo(
    () => [...classifications].sort((a, b) => schemeRank(a.slug) - schemeRank(b.slug)),
    [classifications],
  )

  const loadNodesForSlug = useCallback(async (s: string) => {
    if (!supabase) return
    setLoading(true)
    setError(null)
    const { data: cls, error: ec } = await supabase
      .from('classification')
      .select('id')
      .eq('slug', s)
      .maybeSingle()
    if (ec || !cls) {
      setLoading(false)
      if (ec) setError(ec.message)
      return
    }
    const { data, error: e } = await supabase
      .from('node')
      .select('id, classification_id, code, label, parent_code, level, is_leaf')
      .eq('classification_id', (cls as { id: string }).id)
      .order('code')
      .limit(100000)
    setLoading(false)
    if (e) {
      setError(e.message)
      return
    }
    setNodes((data ?? []) as NodeRow[])
  }, [])

  useEffect(() => {
    if (!isSupabaseConfigured() || !supabase) {
      return
    }
    void (async () => {
      try {
        const { data, error: e } = await supabase
          .from('classification')
          .select('id, slug, label, version')
          .order('slug')
        if (e) throw e
        const rows = (data ?? []) as ClassificationRow[]
        setClassifications(rows)
        if (!rows.length) {
          setError('No classifications in database. Run npm run ingest after applying the SQL migration.')
          setLoading(false)
          return
        }
        const first =
          [...rows].sort((a, b) => schemeRank(a.slug) - schemeRank(b.slug))[0]?.slug ??
          SCHEME_ORDER[0]
        const url = readUrl()
        const startSlug =
          url.scheme && rows.some((r) => r.slug === url.scheme) ? url.scheme : first
        setSlug(startSlug)

        setLoading(true)
        setError(null)
        const startC = rows.find((r) => r.slug === startSlug)
        if (startC) {
          const { data: nds, error: en } = await supabase
            .from('node')
            .select('id, classification_id, code, label, parent_code, level, is_leaf')
            .eq('classification_id', startC.id)
            .order('code')
            .limit(100000)
          setLoading(false)
          if (en) setError(en.message)
          else setNodes((nds ?? []) as NodeRow[])

          if (url.code && startC) {
            const { data: n } = await supabase
              .from('node')
              .select('*')
              .eq('classification_id', startC.id)
              .eq('code', url.code)
              .maybeSingle()
            if (n) setSelected(n as NodeRow)
          }
        } else {
          setLoading(false)
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
        setLoading(false)
      }
    })()
  }, [])

  useEffect(() => {
    if (!selected || !classification || !supabase) {
      return
    }
    void (async () => {
      setMapsLoading(true)
      const { data: links, error: e1 } = await supabase
        .from('correspondence')
        .select('*')
        .eq('source_classification_id', classification.id)
        .eq('source_code', selected.code)
      if (e1) {
        setCorr([])
        setMapsLoading(false)
        return
      }
      const rows = (links ?? []) as CorrespondenceRow[]
      setCorr(rows)

      const byClass = new Map<string, Set<string>>()
      for (const r of rows) {
        if (!byClass.has(r.target_classification_id)) byClass.set(r.target_classification_id, new Set())
        byClass.get(r.target_classification_id)!.add(r.target_code)
      }

      const labelMap = new Map<string, string>()
      for (const [classId, codes] of byClass) {
        const codesArr = [...codes]
        for (let i = 0; i < codesArr.length; i += 500) {
          const chunk = codesArr.slice(i, i + 500)
          const { data: nds } = await supabase
            .from('node')
            .select('code, label')
            .eq('classification_id', classId)
            .in('code', chunk)
          for (const n of nds ?? []) {
            labelMap.set(`${classId}:${(n as { code: string }).code}`, (n as { label: string }).label)
          }
        }
      }
      setTargetLabels(labelMap)
      const { data: allC } = await supabase.from('classification').select('id, slug, label, version')
      const m = new Map<string, ClassificationRow>()
      for (const c of (allC ?? []) as ClassificationRow[]) m.set(c.id, c)
      setTargetClassById(m)
      setMapsLoading(false)
    })()
  }, [selected, classification])

  const onSelectScheme = async (next: string) => {
    setSlug(next)
    setSelected(null)
    writeUrl(next, '')
    await loadNodesForSlug(next)
  }

  const onSelectNode = (node: NodeRow) => {
    setSelected(node)
    writeUrl(slug, node.code)
  }

  if (!isSupabaseConfigured() || !supabase) {
    return (
      <div className="explorer">
        <section className="explorer__notice">
          <h1>Industry classification explorer</h1>
          <p>
            Copy <code>web/.env.example</code> to <code>web/.env.local</code> and set{' '}
            <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>.
          </p>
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
              {sortedClassifications.map((c) => (
                <option key={c.id} value={c.slug}>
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
          key={slug}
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
          schemeLabel={`${classification?.label ?? ''} ${classification?.version ?? ''}`}
          correspondence={selected ? corr : []}
          targetLabels={targetLabels}
          targetsMeta={targetClassById}
          loading={Boolean(selected && mapsLoading)}
        />
      </main>
    </div>
  )
}
