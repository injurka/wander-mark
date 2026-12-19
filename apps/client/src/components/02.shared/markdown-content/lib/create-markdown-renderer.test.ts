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
    expect(html).toContain('class="shiki ')
  })

  it('parses answers and vault paths without rewriting code', async () => {
    const link = '[Note](/Vault/Chapter 1/Name (Vue))'
    const html = await render(`<details><summary>Answer</summary>\n\`ref\`\n</details>\n\n${link}\n\n\`${link}\``)
    expect(html).toContain('<code>ref</code>')
    expect(html).toContain('<a href="/Vault/Chapter 1/Name (Vue)">Note</a>')
    expect(html).toContain(`<code>${link}</code>`)
  })
})
