'use client'

import { useEffect, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { apiFetch, apiPatch } from '@/lib/utils/api-fetch'

interface Conversation {
  id: string
  channel: string
  shopRegion: string | null
  externalId: string
  buyerLabel: string | null
  orderId: string | null
  language: string | null
  category: string | null
  status: string
  escalation: string | null
  lastMessageAt: string | null
}
interface Message {
  id: string
  direction: 'in' | 'out'
  body: string
  translationFr: string | null
  status: string
  filterFlags: string[]
  createdAt: string
}

const FILTERS: { label: string; value: string }[] = [
  { label: 'To review', value: 'draft_ready,needs_human' },
  { label: 'Needs human', value: 'needs_human' },
  { label: 'Open', value: 'open' },
  { label: 'Answered', value: 'answered' },
  { label: 'All', value: '' },
]

const STATUS_TONE: Record<string, string> = {
  needs_human: 'bg-red-100 text-red-700',
  draft_ready: 'bg-amber-100 text-amber-800',
  open: 'bg-blue-100 text-blue-700',
  answered: 'bg-green-100 text-green-700',
  closed: 'bg-muted text-muted-foreground',
}

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-IE', { dateStyle: 'short', timeStyle: 'short' }) : '—')

function Badge({ children, tone = 'bg-muted text-muted-foreground' }: { children: React.ReactNode; tone?: string }) {
  return <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${tone}`}>{children}</span>
}

function DraftBox({ msg, onDone }: { msg: Message; onDone: () => void }) {
  const [text, setText] = useState(msg.body)
  useEffect(() => setText(msg.body), [msg.id, msg.body])
  const save = useMutation({
    mutationFn: (body: object) => apiPatch(`/api/support/messages/${msg.id}`, body),
    onSuccess: onDone,
  })
  const editable = msg.status === 'draft' || msg.status === 'approved'
  const changed = text.trim() !== msg.body.trim()
  return (
    <div className="border border-amber-300 rounded p-2 space-y-2 bg-amber-50/40">
      <div className="flex items-center gap-2 text-[11px]">
        <span className="font-semibold">Draft reply</span>
        <Badge tone={msg.status === 'approved' ? 'bg-green-100 text-green-700' : msg.status === 'rejected' ? 'bg-red-100 text-red-700' : undefined}>{msg.status}</Badge>
        {msg.filterFlags.map((f) => <Badge key={f} tone="bg-red-100 text-red-700">filter: {f}</Badge>)}
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        disabled={!editable}
        rows={4}
        className="w-full text-xs border border-border rounded p-1.5 bg-background"
      />
      {msg.translationFr ? <p className="text-[11px] text-muted-foreground"><span className="font-semibold">FR :</span> {msg.translationFr}</p> : null}
      {editable ? (
        <div className="flex gap-2">
          {changed ? (
            <button className="text-xs px-2 py-1 rounded border border-border" onClick={() => save.mutate({ body: text })}>Save edit</button>
          ) : null}
          <button
            className="text-xs px-2 py-1 rounded bg-green-600 text-white disabled:opacity-50"
            disabled={changed || msg.status === 'approved'}
            onClick={() => save.mutate({ action: 'approve' })}
          >Approve</button>
          <button className="text-xs px-2 py-1 rounded bg-red-600 text-white" onClick={() => save.mutate({ action: 'reject' })}>Reject (I answer)</button>
        </div>
      ) : null}
      {save.isError ? <div className="text-[11px] text-destructive">{(save.error as Error).message}</div> : null}
      <p className="text-[10px] text-muted-foreground">Approved replies are sent by the support agent on the buyer&apos;s channel.</p>
    </div>
  )
}

function Thread({ id }: { id: string }) {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({
    queryKey: ['support-conversation', id],
    queryFn: () => apiFetch<{ data: { conversation: Conversation; messages: Message[] } }>(`/api/support/conversations/${id}`),
  })
  if (isLoading || !data) return <p className="text-xs text-muted-foreground">Loading…</p>
  const { conversation: c, messages } = data.data
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['support-conversation', id] })
    qc.invalidateQueries({ queryKey: ['support-conversations'] })
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-semibold">{c.buyerLabel ?? c.externalId}</span>
        <Badge>{c.channel}{c.shopRegion ? ` · ${c.shopRegion}` : ''}</Badge>
        {c.language ? <Badge>{c.language.toUpperCase()}</Badge> : null}
        {c.category ? <Badge>{c.category}</Badge> : null}
        <Badge tone={STATUS_TONE[c.status]}>{c.status}</Badge>
        {c.orderId ? <span className="text-muted-foreground">order {c.orderId}</span> : null}
      </div>
      {c.escalation ? <div className="text-xs rounded border border-red-300 bg-red-50 p-2"><span className="font-semibold">Needs a human:</span> {c.escalation}</div> : null}
      <div className="space-y-2">
        {messages.filter((m) => m.direction === 'in' || m.status === 'sent').map((m) => (
          <div key={m.id} className={`max-w-[80%] rounded p-2 text-xs ${m.direction === 'in' ? 'bg-muted' : 'bg-primary/10 ml-auto'}`}>
            <p className="whitespace-pre-wrap">{m.body}</p>
            {m.direction === 'in' && m.translationFr ? <p className="mt-1 text-[11px] text-muted-foreground">FR : {m.translationFr}</p> : null}
            <p className="mt-1 text-[10px] text-muted-foreground">{when(m.createdAt)}</p>
          </div>
        ))}
      </div>
      {messages.filter((m) => m.direction === 'out' && m.status !== 'sent').map((m) => (
        <DraftBox key={m.id} msg={m} onDone={refresh} />
      ))}
    </div>
  )
}

export default function SupportPage() {
  const [filter, setFilter] = useState(FILTERS[0].value)
  const [selected, setSelected] = useState<string | null>(null)
  const { data, isLoading } = useQuery({
    queryKey: ['support-conversations', filter],
    queryFn: () => apiFetch<{ data: { conversations: Conversation[] } }>(`/api/support/conversations${filter ? `?status=${filter}` : ''}`),
  })
  const rows = data?.data.conversations ?? []
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <h1 className="text-sm font-semibold">Customer support ({rows.length})</h1>
        <div className="flex gap-1">
          {FILTERS.map((f) => (
            <button
              key={f.label}
              onClick={() => { setFilter(f.value); setSelected(null) }}
              className={`text-xs px-2 py-0.5 rounded border ${filter === f.value ? 'bg-primary text-primary-foreground border-primary' : 'border-border'}`}
            >{f.label}</button>
          ))}
        </div>
      </div>
      <p className="text-xs text-muted-foreground max-w-3xl">
        Buyer messages from TikTok Shop (then email, eBay, Amazon). The support agent drafts each reply from the product
        catalogue and the order status; review, edit, approve or reject it here. Refunds, cancellations and discounts are never granted automatically.
      </p>
      <div className="grid grid-cols-[minmax(260px,1fr)_2fr] gap-4">
        <div className="border border-border rounded divide-y divide-border">
          {isLoading ? <p className="p-2 text-xs text-muted-foreground">Loading…</p> : null}
          {!isLoading && rows.length === 0 ? <p className="p-2 text-xs text-muted-foreground">No conversation.</p> : null}
          {rows.map((c) => (
            <button
              key={c.id}
              onClick={() => setSelected(c.id)}
              className={`w-full text-left p-2 text-xs hover:bg-muted/60 ${selected === c.id ? 'bg-muted' : ''}`}
            >
              <div className="flex items-center gap-1.5">
                <span className="font-medium truncate">{c.buyerLabel ?? c.externalId}</span>
                <Badge>{c.channel}{c.shopRegion ? ` · ${c.shopRegion}` : ''}</Badge>
                <span className="ml-auto text-[10px] text-muted-foreground">{when(c.lastMessageAt)}</span>
              </div>
              <div className="mt-1 flex gap-1">
                <Badge tone={STATUS_TONE[c.status]}>{c.status}</Badge>
                {c.category ? <Badge>{c.category}</Badge> : null}
                {c.language ? <Badge>{c.language.toUpperCase()}</Badge> : null}
              </div>
            </button>
          ))}
        </div>
        <div className="border border-border rounded p-3 min-h-[300px]">
          {selected ? <Thread id={selected} /> : <p className="text-xs text-muted-foreground">Select a conversation.</p>}
        </div>
      </div>
    </div>
  )
}
