// bun run check:vault "/path/to/export/content/Frontend/05 Frameworks/Vue"
import { createRequire } from 'node:module'
import path from 'node:path'
import { createMarkdownRenderer } from '../apps/client/src/components/02.shared/markdown-content/lib/create-markdown-renderer'

const root = process.argv[2]
if (!root)
  throw new Error('Provide the exported Markdown directory')
const requireClient = createRequire(new URL('../apps/client/package.json', import.meta.url))
const { parse, compileScript, compileTemplate, version } = requireClient('@vue/compiler-sfc')
let files = 0
let components = 0
let failures = 0
for await (const name of new Bun.Glob('**/*.md').scan({ cwd: root })) {
  files++
  const raw = await Bun.file(path.join(root, name)).text()
  const source = raw.replace(/^---\r?\n[\s\S]*?\n---\s*/, '')
  try {
    const md = await createMarkdownRenderer({ source, shikiTheme: 'catppuccin-latte', imageBasePath: '' })
    const html = md.render(source)
    if (!html.trim() && source.trim())
      throw new Error('Empty page')
    if (html.includes('data-language="dataview"'))
      throw new Error('Unresolved Dataview query')
    for (const token of md.parse(source, {})) {
      if (token.type !== 'fence' || !/<script\b/.test(token.content) || !token.content.includes('</script>') || !token.content.includes('</template>'))
        continue
      const { descriptor, errors } = parse(token.content, { filename: 'Example.vue' })
      if (descriptor.scriptSetup && !errors.length)
        compileScript(descriptor, { id: 'check' })
      if (descriptor.template)
        errors.push(...compileTemplate({ id: 'check', filename: 'Example.vue', source: descriptor.template.content }).errors)
      if (errors.length)
        throw new Error(`Block at line ${(token.map?.[0] ?? 0) + 1}: ${errors[0]}`)
      components++
    }
  }
  catch (error) {
    failures++
    console.error(name, error)
  }
}
console.log(`${files} pages, ${components} SFCs (Vue ${version}), ${failures} failures`)
if (!files || failures)
  process.exitCode = 1
