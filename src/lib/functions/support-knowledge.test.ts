import { describe, expect, it } from 'vitest'
import { isMeaningfulChange, knowledgeId, LANG_RE, SLUG_RE } from './support-knowledge'

const base = { layer: 'policy', channel: 'website', title: 'Returns', body: '14 days', source: null, status: 'active' }

describe('knowledge helpers', () => {
  it('builds ids from slug and language', () => {
    expect(knowledgeId('returns-website', 'fr')).toBe('returns-website:fr')
  })
  it('accepts kebab-case slugs and 2-letter languages only', () => {
    expect(SLUG_RE.test('scenario-affiliate-program')).toBe(true)
    expect(SLUG_RE.test('Bad Slug')).toBe(false)
    expect(SLUG_RE.test('a--b')).toBe(false)
    expect(LANG_RE.test('en')).toBe(true)
    expect(LANG_RE.test('eng')).toBe(false)
  })
  it('detects meaningful changes', () => {
    expect(isMeaningfulChange(base, { layer: 'policy', channel: 'website', title: 'Returns', body: '14 days' })).toBe(false)
    expect(isMeaningfulChange(base, { layer: 'policy', channel: 'website', title: 'Returns', body: '30 days' })).toBe(true)
    expect(isMeaningfulChange(base, { layer: 'policy', channel: 'website', title: 'Returns', body: '14 days', status: 'archived' })).toBe(true)
    expect(isMeaningfulChange(base, { layer: 'policy', channel: 'website', title: 'Returns', body: '14 days', source: 'x' })).toBe(true)
  })
})
