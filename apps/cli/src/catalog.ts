import path from 'node:path'
import { parse } from 'yaml'
import { FRONT_MATTER_REGEX } from './constants.js'

const tagSeparator = /[,\s]+/
const hashPrefix = /^#/
const practiceHeading = /^## Практика\s*$/m
const fieldTest = /^(level|status) = "([^"]+)"$/
const cellCharacters = /[\r\n|]/g
const openingBracket = /</g
const newLine = /\r?\n/
const tagFilter = /^-?#[\w/-]+$/
const ascending = / ASC$/
const limitClause = /^LIMIT \d+$/
const columnPattern = /^(level|status|verified|canonical|file\.folder) AS "([^"]+)"$/

export interface NoteFields {
  level?: string
  status?: string
  verified?: string
  vue_version?: string
  aliases?: string[]
  type?: string
}

export interface CatalogNote extends NoteFields {
  title: string
  url: string
  folder: string
  canonical: string
  tags: string[]
  practice: boolean
}

export interface Catalog {
  notes: Map<string, CatalogNote>
  attachments: Map<string, string>
}

function strings(value: unknown): string[] {
  return (Array.isArray(value) ? value : [value]).filter((item): item is string => typeof item === 'string' && !!item.trim())
}

export function readNote(content: string, title: string, url: string): CatalogNote {
  const match = content.match(FRONT_MATTER_REGEX)
  let data: Record<string, unknown> = {}
  if (match) {
    try {
      data = parse(match[1], { maxAliasCount: 20, logLevel: 'silent' }) || {}
    }
    catch {
      console.warn('Invalid YAML:', url)
    }
  }
  const aliases = strings(data.aliases ?? data.alias)
  const fields: NoteFields = {}
  for (const key of ['level', 'status', 'verified', 'vue_version', 'type'] as const) {
    if (typeof data[key] === 'string')
      fields[key] = data[key]
  }
  if (aliases.length)
    fields.aliases = aliases
  return {
    ...fields,
    url,
    title,
    tags: strings(data.tags ?? data.tag).flatMap(t => t.split(tagSeparator)).map(t => t.replace(hashPrefix, '')).filter(Boolean),
    folder: path.posix.dirname(url).slice(1),
    canonical: typeof data.canonical === 'string' ? data.canonical : '',
    practice: practiceHeading.test(content),
  }
}

export function metadata(note?: CatalogNote): NoteFields {
  if (!note)
    return {}
  const { level, status, verified, vue_version, aliases, type } = note
  return { level, status, verified, vue_version, aliases, type }
}

export function registerAliases(catalog: Catalog, files: Map<string, string>, ambiguous: Set<string>) {
  const aliases = new Map<string, string>()
  for (const note of catalog.notes.values()) {
    for (const alias of note.aliases ?? []) {
      if (files.has(alias) || ambiguous.has(alias))
        continue
      if (aliases.has(alias) && aliases.get(alias) !== note.url) {
        aliases.delete(alias)
        ambiguous.add(alias)
      }
      else {
        aliases.set(alias, note.url)
      }
    }
  }
  aliases.forEach((url, alias) => files.set(alias, url))
}

// Keep the query grammar deliberately small. Unknown clauses retain their source.
function predicate(expression: string): ((n: CatalogNote) => boolean) | undefined {
  switch (expression) {
    case '': return () => true
    case 'canonical': return n => !!n.canonical
    case '!canonical': return n => !n.canonical
    case 'contains(file.content, "## Практика")': return n => n.practice
    case 'date(today) - verified > dur(180 days)': return n => Date.parse(n.verified ?? '') < Date.now() - 180 * 86400000
    case '!canonical AND type = "note" AND !contains(string(file.folder), "99 Internals")':
      return n => !n.canonical && n.type === 'note' && !n.folder.includes('99 Internals')
    case '!any(map(file.tags, (t) => startswith(t, "vue/")))':
      return n => !n.tags.some(t => t.startsWith('vue/'))
  }
  const tests = expression.split(' OR ').map(s => fieldTest.exec(s))
  if (tests.every(Boolean))
    return n => tests.some(m => m && n[m[1] as 'level' | 'status'] === m[2])
}

function cell(value: string | undefined) {
  return value?.replace(cellCharacters, ' ').replace(openingBracket, '&lt;') || '—'
}

function table(headers: string[], rows: string[][]) {
  return [headers, headers.map(() => '---'), ...rows].map(row => `| ${row.map(cell).join(' | ')} |`).join('\n')
}

export function renderQuery(query: string, catalog: Catalog): string | undefined {
  const [select, from, ...clauses] = query.trim().split(newLine).map(s => s.trim())
  if (!from?.startsWith('FROM '))
    return
  const tags = from.slice(5).split(' AND ')
  if (tags.some(t => !tagFilter.test(t)))
    return
  let notes = [...catalog.notes.values()].filter(n => tags.every((term) => {
    const tag = term.slice(term.indexOf('#') + 1)
    return n.tags.some(t => t === tag || t.startsWith(`${tag}/`)) !== term.startsWith('-')
  }))
  if (select === 'TABLE length(rows) AS "Заметок"' && clauses.join(' ') === 'FLATTEN file.tags AS tag GROUP BY tag SORT length(rows) DESC') {
    const counts = new Map<string, number>()
    for (const n of notes) {
      const expanded = new Set(n.tags.flatMap(t => t.split('/').map((_, i, a) => a.slice(0, i + 1).join('/'))))
      expanded.forEach(t => counts.set(t, (counts.get(t) ?? 0) + 1))
    }
    const rows = [...counts]
    return table(['Тег', 'Заметок'], rows.sort((a, b) => b[1] - a[1]).map(([t, count]) => [`#${t}`, String(count)]))
  }
  for (const clause of clauses) {
    if (clause.startsWith('WHERE ')) {
      const test = predicate(clause.slice(6))
      if (!test)
        return
      notes = notes.filter(test)
    }
    else if (clause.startsWith('SORT ')) {
      const keys = clause.slice(5).split(', ').map(s => s.replace('file.name', 'title').replace(ascending, ''))
      if (!keys.every(k => ['level', 'title', 'verified', 'canonical'].includes(k)))
        return
      notes.sort((a, b) => {
        for (const key of keys as (keyof CatalogNote)[]) {
          const order = String(a[key] ?? '').localeCompare(String(b[key] ?? ''), 'ru', { numeric: true })
          if (order)
            return order
        }
        return 0
      })
    }
    else if (limitClause.test(clause)) {
      notes = notes.slice(0, Number(clause.slice(6)))
    }
    else {
      return
    }
  }
  const link = (n: CatalogNote) => `[${cell(n.title)}](${n.url})`
  if (select === 'LIST' || select === 'LIST level AS "Уровень"')
    return notes.map(n => `- ${link(n)}${select === 'LIST' ? '' : ` · ${cell(n.level)}`}`).join('\n') || '_Нет записей._'
  if (!select.startsWith('TABLE '))
    return
  const columns = select.slice(6).split(', ').map(c => columnPattern.exec(c))
  if (columns.some(c => !c))
    return
  return table(['Заметка', ...columns.map(c => c![2])], notes.map(n => [
    link(n),
    ...columns.map(c => cell(n[c![1].replace('file.', '') as 'level' | 'status' | 'verified' | 'canonical' | 'folder'])),
  ]))
}
