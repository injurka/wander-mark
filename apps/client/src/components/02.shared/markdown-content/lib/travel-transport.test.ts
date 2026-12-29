import { describe, expect, it } from 'vitest'
import { createMarkdownRenderer } from './create-markdown-renderer'
import { renderTransport } from './travel-transport'

const metro = `type: metro
title: MRT
showMap: true
routes:
  - from: Bugis (DT14)
    to: Botanic Gardens (DT9)
    line: Downtown Line
    code: DT
    direction: Bukit Panjang
    stops: 5`

describe('travel transport', () => {
  it('renders a bus route, walking connection and transfer without truncating the route code', () => {
    const html = renderTransport(`type: bus
title: City Express
routes:
  - from: Park
    to: Centre
    route: City Bus
    code: 007
    operator: Express
    color: "#abc"
    stops: 22
    walk: 250 м
  - from: Centre
    to: Airport
    route: Shuttle
    direction: Terminal 2`)
    expect(html).toContain('aria-label="Автобус"')
    expect(html).toContain('>007<')
    expect(html).toContain('Express')
    expect(html).toContain('--ride-color:#abc')
    expect(html).toContain('22 остановки')
    expect(html).toContain('250 м')
    expect(html).toContain('Пересадка')
    expect(html).toContain('В сторону «Terminal 2»')
    expect(html).not.toContain('travel-metro-map')
  })

  it('matches station names with shared codes, orders intermediate stops and respects showMap', () => {
    const html = renderTransport(metro)!
    expect(html).toContain('class="travel-metro-map" open')
    expect(html).toContain('Схема маршрута · Сингапур')
    expect(html).toContain('5 станций · ≈')
    expect(html).toContain('<li>Little India')
    expect(html.indexOf('Little India')).toBeLessThan(html.indexOf('Newton'))
    expect(html).toContain('<polyline')
    expect(html).not.toContain('NaN')
    expect(renderTransport(metro.replace('true', 'false'))).toContain('class="travel-metro-map">')
  })

  it('follows the short arc across the end of a circular line', () => {
    const html = renderTransport(`type: metro
routes:
  - from: HarbourFront (CC29)
    to: Nicoll Highway (CC5)
    line: Circle Line
    code: CC
    stops: 7`)
    expect(html).toContain('<li>Keppel')
    expect(html).toContain('<li>Promenade')
    expect(html).not.toContain('Telok Blangah')
  })

  it('keeps the original ride without guessing when a code or stop count contradicts the catalogue', () => {
    for (const source of [metro.replace('DT14', 'DT19'), metro.replace('stops: 5', 'stops: 4')]) {
      const html = renderTransport(source)
      expect(html).toContain('Bugis')
      expect(html).toContain('Botanic Gardens')
      expect(html).not.toContain('travel-stops')
      expect(html).not.toContain('travel-metro-map')
    }
  })

  it('escapes YAML values and discards invalid CSS colors', () => {
    const html = renderTransport(`type: bus
title: "<script>alert(1)</script>"
routes:
  - from: "<img src=x>"
    to: "A & B"
    route: "<a>"
    color: "#000; background:url(evil)"`)
    expect(html).toContain('&lt;script&gt;')
    expect(html).toContain('&lt;img src=x&gt;')
    expect(html).toContain('A &amp; B')
    expect(html).not.toMatch(/<script|<img|<a>|url\(/)
  })

  it('leaves malformed, unsupported or incomplete blocks to the normal code fallback', () => {
    expect(renderTransport('type: bus\nroutes: [')).toBeUndefined()
    expect(renderTransport('type: rocket\nroutes: []')).toBeUndefined()
    expect(renderTransport(`${metro}\n  - from: Centre`)).toBeUndefined()
    expect(renderTransport('type: bus\nroutes: [null]')).toBeUndefined()
  })

  it('handles valid and invalid fences in the same note', async () => {
    const source = ['```transport', metro, '```', '', '```transport', 'type: bus', '```', '', '## Next'].join('\n')
    const md = await createMarkdownRenderer({ source, shikiTheme: 'catppuccin-latte', imageBasePath: '' })
    const html = md.render(source)
    expect(html).toContain('class="travel-transport"')
    expect(html).toContain('class="code-example" data-language="transport"')
    expect(html).toContain('<h2>Next</h2>')
  })
})
