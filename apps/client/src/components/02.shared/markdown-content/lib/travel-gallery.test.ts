import { describe, expect, it } from 'vitest'
import { parseGallery } from '../../../../shared/lib/parse-gallery'
import { renderGallery } from './travel-gallery'

describe('travel photo galleries', () => {
  it('accepts Obsidian indentation and resolves nested photos through vault media', () => {
    const html = renderGallery('title: "Exit near *Great Wall*"\r\nimages: [\n"1.jpg",\n\t"_/03/Вид 2.webp"\n]', '/vault/')
    expect(html).toContain('Exit near <em>Great Wall</em>')
    expect(html).toContain('2 фото')
    expect(html).toContain('src="/vault/_/1.jpg"')
    expect(html).toContain(`src="/vault/_/${encodeURIComponent('Вид 2.webp')}"`)
    expect(html).toContain('alt="Exit near Great Wall · 2/2"')
    expect(html?.match(/<button type="button"/g)).toHaveLength(2)
    expect(html?.match(/loading="lazy"/g)).toHaveLength(2)
  })

  it('keeps vault-relative paths when collecting media for offline use', () => {
    expect(parseGallery('images: ["_/03/pano.webp", "./map.jpg"]')).toEqual({
      title: '',
      images: ['_/03/pano.webp', 'map.jpg'],
    })
  })

  it('supports lists and single images, keeping the order without duplicates', () => {
    const html = renderGallery('images:\n- b.webp\n- a.png\n- b.webp', '')
    expect(html?.match(/src="[^"]+"/g)).toEqual(['src="_/b.webp"', 'src="_/a.png"'])
    expect(renderGallery('images: ./map.svg', '')).toContain('src="_/map.svg"')
  })

  it('treats HTML in captions and photo names as text', () => {
    const html = renderGallery('title: \'<img src=x onerror="bad">\'\nimages: [\'a"b.png\']', '')
    expect(html).toContain('&lt;img src=x onerror=&quot;bad&quot;&gt;')
    expect(html).toContain('src="_/a%22b.png"')
    expect(html?.match(/<img/g)).toHaveLength(1)
  })

  it.each([
    'images: []',
    'images: [one.webp',
    'images: [ok.jpg, 1]',
    'images: [../x.jpg]',
    'images: [//other.test/x.jpg]',
    'images: https://other.test/x.png',
    'images: x.pdf',
    'images: ["\\uD800.jpg"]',
    'images: [ &a x.png, *a ]',
  ])('falls back to the source for invalid input %s', (source) => {
    expect(renderGallery(source, '')).toBeUndefined()
  })
})
