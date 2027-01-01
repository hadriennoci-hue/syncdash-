import { describe, expect, it } from 'vitest'
import { conversationKey, directionOf, parseTtMessage, ttTime } from './support-tiktok'
import { statusAfterDecision } from './support-agent'

describe('TikTok support helpers', () => {
  it('keys conversations by shop', () => {
    expect(conversationKey('FR', '123')).toBe('tiktok-fr-123')
  })
  it('parses text and order cards', () => {
    expect(parseTtMessage({ type: 'TEXT', content: '{"content":" Hello "}' })).toEqual({ body: 'Hello', orderId: null })
    expect(parseTtMessage({ type: 'ORDER_CARD', content: '{"order_id":"5768"}' }).orderId).toBe('5768')
    expect(parseTtMessage({ type: 'IMAGE', content: '{"url":"x"}' }).body).toBe('[image]')
    expect(parseTtMessage({ type: 'TEXT', content: 'not json' }).body).toBe('not json')
  })
  it('never takes an order id from buyer text', () => {
    expect(parseTtMessage({ type: 'TEXT', content: '{"content":"my order 576812345678901234"}' }).orderId).toBeNull()
  })
  it('maps sender roles', () => {
    expect(directionOf('BUYER')).toBe('in')
    expect(directionOf('SHOP')).toBe('out')
    expect(directionOf('CUSTOMER_SERVICE')).toBe('out')
    expect(directionOf('SYSTEM')).toBeNull()
  })
  it('converts seconds and milliseconds', () => {
    expect(ttTime(1767225600)).toBe('2026-01-01T00:00:00.000Z')
    expect(ttTime(1767225600000)).toBe('2026-01-01T00:00:00.000Z')
  })
  it('sends escalations and missing drafts to a human', () => {
    expect(statusAfterDecision({ escalation: 'refund', draft: { body: 'x' } })).toBe('needs_human')
    expect(statusAfterDecision({ escalation: null, draft: null })).toBe('needs_human')
    expect(statusAfterDecision({ escalation: null, draft: { body: 'x' } })).toBe('draft_ready')
  })
})

import { orderFacts } from './support-agent'
describe('orderFacts', () => {
  it('keeps delivery facts only', () => {
    const f = orderFacts({
      id: '5768', status: 'IN_TRANSIT', create_time: 1767225600, tracking_number: 'LX1', shipping_provider: 'An Post',
      recipient_address: { full_address: 'secret' }, buyer_email: 'x@y.z', line_items: [{ product_name: 'Cestus 333' }],
    })
    expect(f).toMatchObject({ id: '5768', status: 'IN_TRANSIT', created: '2026-01-01', carrier: 'An Post', trackingNumber: 'LX1', items: ['Cestus 333'] })
    expect(JSON.stringify(f)).not.toContain('secret')
    expect(JSON.stringify(f)).not.toContain('x@y.z')
  })
})

import { emailSubject } from './support-agent'
describe('emailSubject', () => {
  it('prefixes Re: once', () => {
    expect(emailSubject('Subject: Order question\n\nHi')).toBe('Re: Order question')
    expect(emailSubject('Subject: RE: Order question\n\nHi')).toBe('RE: Order question')
    expect(emailSubject('no subject line')).toBe('Re: your message to Tech Store by ACER')
  })
})
