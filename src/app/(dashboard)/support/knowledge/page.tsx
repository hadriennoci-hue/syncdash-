'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { apiFetch } from '@/lib/utils/api-fetch'

/**
 * Read-only view of the support agent's knowledge base. Changes are made by Claude through the API after Hadrien
 * approves them, so every edit is versioned and explained; this page shows the current text and its history.
 */

interface Entry {
  id: string
  slug: string
  language: string
  layer: string
  channel: string
  title: string
  body: string
  source: string | null
  status: string
  version: number
  updatedBy: string | null
  updatedAt: string
}
interface HistoryRow {
  id: string
  version: number
  title: string
  body: string
  status: string
  note: string | null
  changedBy: string | null
  changedAt: string
}

const LAYERS: { label: string; value: string }[] = [
  { label: 'All', value: '' },
  { label: 'Official texts', value: 'policy' },
  { label: 'Scenarios', value: 'scenario' },
  { label: 'FAQ', value: 'faq' },
  { label: 'Rules', value: 'rule' },
  { label: 'Links', value: 'link' },
]

const when = (iso: string) => new Date(iso).toLocaleString('en-IE', { dateStyle: 'short', timeStyle: 'short' })

function Badge({ children }: { children: React.ReactNode }) {
  return <span className="inline-block rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">{children}</span>
}

function Detail({ entry }: { entry: Entry }) {
  const { data, isLoading } = useQuery({
    queryKey: ['support-knowledge', entry.slug, entry.language],
    queryFn: () => apiFetch<{ data: { entry: Entry; history: HistoryRow[] } }>(
      `/api/support/knowledge/${entry.slug}?language=${entry.language}`),
  })
  const [open, setOpen] = useState<string | null>(null)
  const history = data?.data.history ?? []
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">{entry.title}</h2>
        <div className="mt-1 flex flex-wrap gap-1">
          <Badge>{entry.layer}</Badge><Badge>{entry.channel}</Badge><Badge>{entry.language}</Badge>
          <Badge>v{entry.version}</Badge>{entry.status !== 'active' && <Badge>{entry.status}</Badge>}
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          <code>{entry.slug}</code> · updated {when(entry.updatedAt)}{entry.updatedBy ? ` by ${entry.updatedBy}` : ''}
          {entry.source ? ` · source: ${entry.source}` : ''}
        </p>
      </div>
      <pre className="whitespace-pre-wrap rounded border bg-muted/30 p-3 font-sans text-sm">{entry.body}</pre>
      <div>
        <h3 className="mb-2 text-sm font-semibold">History</h3>
        {isLoading && <p className="text-xs text-muted-foreground">Loading…</p>}
        <ul className="space-y-1">
          {history.map((h) => (
            <li key={h.id} className="rounded border text-sm">
              <button type="button" className="flex w-full items-center justify-between px-2 py-1 text-left"
                onClick={() => setOpen(open === h.id ? null : h.id)}>
                <span>v{h.version} · {when(h.changedAt)}{h.changedBy ? ` · ${h.changedBy}` : ''}{h.note ? ` — ${h.note}` : ''}</span>
                <span className="text-xs text-muted-foreground">{open === h.id ? 'hide' : 'show'}</span>
              </button>
              {open === h.id && (
                <pre className="whitespace-pre-wrap border-t bg-muted/20 p-2 font-sans text-xs">{h.title}{'\n\n'}{h.body}</pre>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

export default function SupportKnowledgePage() {
  const [layer, setLayer] = useState('')
  const [archived, setArchived] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const { data, isLoading } = useQuery({
    queryKey: ['support-knowledge', layer, archived],
    queryFn: () => apiFetch<{ data: { entries: Entry[] } }>(
      `/api/support/knowledge?${new URLSearchParams({ ...(layer ? { layer } : {}), ...(archived ? { archived: '1' } : {}) })}`),
  })
  const entries = data?.data.entries ?? []
  const current = entries.find((e) => e.id === selected) ?? null

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Support knowledge</h1>
        <p className="text-sm text-muted-foreground">
          What the support agent knows besides the product catalogue. Read-only: changes go through Claude after approval, and every version is kept.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {LAYERS.map((l) => (
          <button key={l.value} type="button" onClick={() => { setLayer(l.value); setSelected(null) }}
            className={`rounded border px-2 py-1 text-xs ${layer === l.value ? 'bg-primary text-primary-foreground' : ''}`}>
            {l.label}
          </button>
        ))}
        <label className="ml-2 flex items-center gap-1 text-xs">
          <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> show archived
        </label>
      </div>
      <div className="grid gap-4 md:grid-cols-[320px_1fr]">
        <ul className="space-y-1">
          {isLoading && <li className="text-sm text-muted-foreground">Loading…</li>}
          {!isLoading && entries.length === 0 && <li className="text-sm text-muted-foreground">No entries yet.</li>}
          {entries.map((e) => (
            <li key={e.id}>
              <button type="button" onClick={() => setSelected(e.id)}
                className={`w-full rounded border px-2 py-1.5 text-left text-sm ${selected === e.id ? 'border-primary bg-muted' : ''}`}>
                <div className="font-medium">{e.title}</div>
                <div className="mt-0.5 flex gap-1"><Badge>{e.layer}</Badge><Badge>{e.channel}</Badge><Badge>{e.language}</Badge><Badge>v{e.version}</Badge></div>
              </button>
            </li>
          ))}
        </ul>
        <div>{current ? <Detail entry={current} /> : <p className="text-sm text-muted-foreground">Select an entry.</p>}</div>
      </div>
    </div>
  )
}
