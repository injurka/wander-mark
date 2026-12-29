import { describe, expect, it } from 'vitest'
import { attachmentPath, collectNoteMedia } from './note-media'

describe('offline media', () => {
  it('uses the same flat paths as gallery rendering and ignores examples', async () => {
    const markdown = [
      '![[_/lunch.webp]]',
      '![map](_/old%20town.png)',
      '<img src="_/inline.png">',
      '```gallery',
      'images: [',
      '"_/02/old town.png",',
      '"bridge.webp"',
      ']',
      '```',
      '[Track](attachment/_/route.gpx)',
      '[Ticket](attachment/old%20town.pdf)',
      '`![[sample.jpg]]`',
      '![ignore](https://example.org/image.png)',
      '```ts',
      '![[no.png]]',
      '```',
    ].join('\n')
    expect(await collectNoteMedia(markdown)).toEqual(new Set([
      '_/lunch.webp',
      '_/old town.png',
      '_/inline.png',
      '_/bridge.webp',
      '_/route.gpx',
      'old town.pdf',
    ]))
  })
  it('rejects invalid and external attachments', () => {
    for (const raw of ['../other.pdf', 'https://x/t.gpx', '%2e%2e/t.gpx', 'invalid%.gpx', 'x.js'])
      expect(attachmentPath(raw)).toBeUndefined()
  })
})
