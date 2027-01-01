import { describe, expect, it } from 'vitest'
import { ebayConversationKey, parseMemberMessages, rtqBody, sameText, xmlEscape, xmlUnescape } from './support-ebay'

const XML = `<GetMemberMessagesResponse><Ack>Success</Ack><MemberMessage>
<MemberMessageExchange><Item><ItemID>123</ItemID><Title>Acer Nitro mouse</Title></Item>
<Question><MessageType>AskSellerQuestion</MessageType><SenderID>buyer_1</SenderID><RecipientID>komputerzz</RecipientID>
<Subject>Question</Subject><Body>Is it &lt;wireless&gt; &amp; RGB?</Body><MessageID>9001</MessageID></Question>
<Response>Yes it is.</Response><CreationDate>2027-01-01T10:00:00.000Z</CreationDate></MemberMessageExchange>
<MemberMessageExchange><Item><ItemID>124</ItemID></Item>
<Question><SenderID>komputerzz</SenderID><Body>our own question</Body><MessageID>9002</MessageID></Question>
<CreationDate>2027-01-01T11:00:00.000Z</CreationDate></MemberMessageExchange>
</MemberMessage></GetMemberMessagesResponse>`

describe('eBay support helpers', () => {
  it('parses buyer questions and skips our own', () => {
    const ex = parseMemberMessages(XML)
    expect(ex).toHaveLength(1)
    expect(ex[0]).toMatchObject({ itemId: '123', sender: 'buyer_1', messageId: '9001', body: 'Is it <wireless> & RGB?', responses: ['Yes it is.'] })
  })
  it('escapes both ways', () => {
    expect(xmlUnescape(xmlEscape(`a<b>&"'`))).toBe(`a<b>&"'`)
  })
  it('keys conversations per item and buyer', () => {
    expect(ebayConversationKey('123', 'Buyer One')).toBe('ebay-123-buyer_one')
    expect(ebayConversationKey(null, 'x')).toBe('ebay-noitem-x')
  })
  it('builds a private reply and refuses long ones', () => {
    const b = rtqBody('123', '9001', 'buyer_1', 'Hi & bye')
    expect(b).toContain('<DisplayToPublic>false</DisplayToPublic>')
    expect(b).toContain('Hi &amp; bye')
    expect(() => rtqBody('1', '2', '3', 'x'.repeat(2001))).toThrow()
  })
  it('compares texts loosely', () => {
    expect(sameText(' Yes  it is.\n', 'yes it is.')).toBe(true)
  })
})
