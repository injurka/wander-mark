import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { expect, test } from 'bun:test'
import { main } from '../src/migrator'

test('exports aliases, static queries and attachments, preserving code and YAML', async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'wm-catalog-'))
  const source = path.join(temp, 'source')
  const output = path.join(temp, 'content')
  try {
    await mkdir(path.join(source, '_'), { recursive: true })
    await writeFile(path.join(source, '_', 'guide.pdf'), '')
    await writeFile(path.join(source, '_', 'diagram.png'), '')
    await writeFile(path.join(source, 'Entry.md'), '---\naliases: [First]\ntags: [vue/core]\nlevel: basic\n---\n# Entry')
    await writeFile(path.join(source, 'Index.md'), [
      '---',
      'canonical: "[[First]]"',
      'tags: [vue/moc]',
      '---',
      '[[First]] ![[diagram.png]] [[guide.pdf|Guide]]',
      '```dataview',
      'TABLE level AS "Level"',
      'FROM #vue AND -#vue/moc',
      'WHERE level = "basic"',
      '```',
      '```ts',
      'const s = "[[First]]"',
      '```',
      '`[[First]]`',
    ].join('\n'))
    await main(source, output, 'Vault', [])
    const result = await readFile(path.join(output, 'Index.md'), 'utf8')
    expect(result).toContain('canonical: "[[First]]"')
    expect(result).toContain('[First](/Vault/Entry) ![[_/diagram.png]] [Guide](attachment/_%2Fguide.pdf)')
    expect(result).toContain('| [Entry](/Vault/Entry) | basic |')
    expect(result).not.toContain('dataview')
    expect(result).toContain('const s = "[[First]]"')
    expect(result).toContain('`[[First]]`')

    const readNav = async () => JSON.parse(await readFile(path.join(output, 'nav.json'), 'utf8'))
    const before = await readNav()
    expect(JSON.stringify(before)).not.toContain('"sysname":"guide"')
    const original = before.find((item: { title: string }) => item.title === 'Index').meta
    await writeFile(path.join(source, 'Entry.md'), '---\naliases: [First]\ntags: [vue/core]\nlevel: middle\n---\n# Entry')
    await main(source, output, 'Vault', [])
    const updated = (await readNav()).find((item: { title: string }) => item.title === 'Index').meta
    expect(updated.lastModified).toBe(original.lastModified)
    expect(updated.revision).not.toBe(original.revision)
  }
  finally {
    await rm(temp, { recursive: true, force: true })
  }
})
