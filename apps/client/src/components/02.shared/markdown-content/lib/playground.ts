import { compileScript, parse } from '@vue/compiler-sfc'
import { transform } from 'sucrase'
import runtime from 'vue/dist/vue.global.prod.js?raw'

// Loaded only after a deliberate run. The user's code never executes in the reader.
export function previewDocument(source: string, language: string) {
  let script = source
  let css = ''
  if (language === 'vue') {
    const { descriptor, errors } = parse(source, { filename: 'Example.vue' })
    if (errors.length)
      throw errors[0]
    if (!descriptor.scriptSetup || !descriptor.template)
      throw new Error('Expected <script setup> and <template>')
    script = compileScript(descriptor, { id: 'preview', inlineTemplate: true }).content
    css = descriptor.styles.map(style => style.content).join('\n')
  }
  const js = transform(script, { transforms: ['typescript', 'imports'], disableESTransforms: true }).code
  const mount = language === 'vue' ? 'Vue.createApp(exports.default).mount("#app")' : ''
  const runner = `
    const output = document.querySelector("pre")
    const print = (...args) => { output.textContent += args.map(String).join(" ") + "\\n" }
    for (const method of ["log", "info", "warn", "error"]) console[method] = print
    window.onerror = print
    window.onunhandledrejection = event => print(event.reason)
    const style = document.createElement("style")
    style.textContent = ${JSON.stringify(css)}
    document.head.append(style)
    const require = name => {
      if (name === "vue") return Vue
      throw new Error("Unsupported import: " + name)
    }
    const exports = {}
    ;(async () => {
      ${js}
      ${mount}
    })().catch(print)
  `
  const escape = (text: string) => text.replace(/<\/script/gi, '<\\/script')
  return `<!doctype html><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
    <style>body{font:16px system-ui;padding:8px}pre{white-space:pre-wrap}button,input{font:inherit}</style>
    <div id="app"></div><pre></pre><script>${escape(runtime)}</script><script>${escape(runner)}</script>`
}
