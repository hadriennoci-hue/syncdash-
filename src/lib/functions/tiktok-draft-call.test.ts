import { describe, it, expect } from 'vitest'
import { isDraftTiktokCall } from './tiktok-api'

const draft = { save_mode: 'AS_DRAFT', title: 'x' }

describe('isDraftTiktokCall', () => {
  it('allows creating or replacing a product saved AS_DRAFT', () => {
    expect(isDraftTiktokCall('/product/202309/products', 'POST', draft)).toBe(true)
    expect(isDraftTiktokCall('/product/202309/products/1730021486469356112', 'PUT', draft)).toBe(true)
  })

  it('refuses anything that could publish', () => {
    expect(isDraftTiktokCall('/product/202309/products/1730021486469356112', 'PUT', { save_mode: 'LISTING' })).toBe(false)
    expect(isDraftTiktokCall('/product/202309/products/1730021486469356112', 'PUT', { title: 'x' })).toBe(false)
    expect(isDraftTiktokCall('/product/202309/products/1730021486469356112/partial_edit', 'POST', draft)).toBe(false)
    expect(isDraftTiktokCall('/product/202309/products/activate', 'POST', draft)).toBe(false)
    expect(isDraftTiktokCall('/product/202309/products/deactivate', 'POST', draft)).toBe(false)
    expect(isDraftTiktokCall('/product/202309/products', 'DELETE', draft)).toBe(false)
    expect(isDraftTiktokCall('/product/202309/products/1/prices/update', 'POST', draft)).toBe(false)
    expect(isDraftTiktokCall('/product/202309/products/1/inventory/update', 'POST', draft)).toBe(false)
  })
})
