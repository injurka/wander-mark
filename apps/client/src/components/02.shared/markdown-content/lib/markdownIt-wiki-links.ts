import type MarkdownIt from 'markdown-it'

// Exported vault paths may contain spaces and balanced parentheses.
// Inline parsing leaves examples and literal code untouched.
export function markdownItWikiLinks(md: MarkdownIt) {
  md.inline.ruler.before('link', 'vault_link', (state, silent) => {
    if (state.src[state.pos] !== '[')
      return false
    const match = /^\[([^\]\n]+)\]\((\/(?!\/)(?:[^()\n]|\([^()\n]*\))*)\)/.exec(state.src.slice(state.pos))
    if (!match)
      return false
    if (!silent) {
      const open = state.push('link_open', 'a', 1)
      open.attrSet('href', match[2])
      state.push('text', '', 0).content = match[1]
      state.push('link_close', 'a', -1)
    }
    state.pos += match[0].length
    return true
  })
}
