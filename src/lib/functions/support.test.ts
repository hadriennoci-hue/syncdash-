import { describe, expect, it } from 'vitest'
import { conversationStatusAfter, nextDraftStatus, parseFlags } from './support'

describe('nextDraftStatus', () => {
  it('approves and rejects drafts', () => {
    expect(nextDraftStatus('draft', 'approve')).toBe('approved')
    expect(nextDraftStatus('draft', 'reject')).toBe('rejected')
    expect(nextDraftStatus('approved', 'reject')).toBe('rejected')
  })
  it('sends an edited approved draft back to draft', () => {
    expect(nextDraftStatus('approved', 'edit')).toBe('draft')
    expect(nextDraftStatus('draft', 'edit')).toBe('draft')
  })
  it('never changes sent, received or rejected messages', () => {
    expect(nextDraftStatus('sent', 'edit')).toBeNull()
    expect(nextDraftStatus('sent', 'reject')).toBeNull()
    expect(nextDraftStatus('received', 'approve')).toBeNull()
    expect(nextDraftStatus('rejected', 'edit')).toBeNull()
    expect(nextDraftStatus('rejected', 'approve')).toBeNull()
    expect(nextDraftStatus('approved', 'approve')).toBeNull()
  })
})

describe('conversationStatusAfter', () => {
  it('hands rejected drafts to a human', () => {
    expect(conversationStatusAfter('rejected')).toBe('needs_human')
    expect(conversationStatusAfter('approved')).toBe('draft_ready')
  })
})

describe('parseFlags', () => {
  it('tolerates bad JSON', () => {
    expect(parseFlags(null)).toEqual([])
    expect(parseFlags('not json')).toEqual([])
    expect(parseFlags('["link"]')).toEqual(['link'])
  })
})
