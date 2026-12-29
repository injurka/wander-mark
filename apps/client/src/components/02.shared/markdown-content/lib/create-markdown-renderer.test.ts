import { describe, expect, it } from 'vitest'
import { createMarkdownRenderer } from './create-markdown-renderer'

async function render(source: string) {
  const renderer = await createMarkdownRenderer({ source, imageBasePath: '', shikiTheme: 'catppuccin-latte' })
  return renderer.render(source)
}

describe('reading notes', () => {
  it('keeps the rest of the article when a language is unknown', async () => {
    const html = await render('```dataview\nLIST <foo>\n```\n\n## Next\n\n```ts\nconst n = 1\n```')
    expect(html).toContain('LIST &lt;foo&gt;')
    expect(html).toContain('<h2>Next</h2>')
    expect(html).toContain('class="code-example" data-language="ts"')
    expect(html).toContain('class="shiki ')
  })

  it('parses vault paths without rewriting code', async () => {
    const link = '[Note](/Vault/Chapter 1/Name (Vue))'
    const html = await render(`${link}\n\n\`${link}\``)
    expect(html).toContain('<a href="/Vault/Chapter 1/Name (Vue)">Note</a>')
    expect(html).toContain(`<code>${link}</code>`)
  })
})

describe('travel notes', () => {
  it('renders route cards in lists alongside galleries and diagrams', async () => {
    const html = await render([
      '* **10:00** — Bus',
      '',
      '    ```transport',
      '    type: bus',
      '    routes:',
      '      - from: Old Town',
      '        to: Port',
      '        route: Express',
      '    ```',
      '',
      '```gallery',
      'images: ["_/01/photo.webp"]',
      '```',
      '',
      '```mermaid',
      'graph LR',
      'A --> B',
      '```',
    ].join('\n'))
    expect(html).toContain('class="travel-transport"')
    expect(html).toContain('src="_/photo.webp"')
    expect(html).toContain('class="mermaid"')
    expect(html).not.toContain('code-example')
  })
  it('falls back to escaped source for unsupported routes and malformed photos', async () => {
    const html = await render('```transport\ntype: car\ntitle: <script>\n```\n\n```gallery\nimages: ["../x.jpg"]\n```')
    expect(html).toContain('&lt;script&gt;')
    expect(html).toContain('data-language="gallery"')
  })
})
