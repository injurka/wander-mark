import { describe, expect, it } from 'vitest'
import { normalizeDiagram } from './render-mermaid'

describe('itinerary labels in Mermaid', () => {
  it('escapes section labels without changing the title, events or times', () => {
    const source = 'timeline\n  title Trip: Friday\n  section Phase 1: City\n    Day 01 : Station 14:30 : Hotel'
    expect(normalizeDiagram(source)).toBe(source.replace('Phase 1:', 'Phase 1#58;'))
  })

  it('quotes multiline edge labels that contain parentheses only once', () => {
    const code = 'graph TD\n  A -->|Flight<br/>8 h (overnight)| B("Airport") -->|"Bus (07:25)"| C'
    const result = normalizeDiagram(code)
    expect(result).toBe(code.replace('|Flight<br/>8 h (overnight)|', '|"Flight<br/>8 h (overnight)"|'))
    expect(normalizeDiagram(result)).toBe(result)
  })

  it('leaves other diagram languages intact', () => {
    const code = 'mindmap\n  root((Atlas))\n    section 1: Coast'
    expect(normalizeDiagram(code)).toBe(code)
  })
})
