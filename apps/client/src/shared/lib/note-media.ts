const attachments = /\]\(attachment\/([^\s)]+)\)/g
const imageLinks = /!\[[^\]\n]*\]\(([^)\n]+)\)|!\[\[([^\]\n]+)\]\]|<img\b[^>]+?\bsrc=["']([^"']+)["']/gi
const galleries = /^[ \t]*(`{3,}|~{3,})gallery[ \t]*\r?\n([\s\S]*?)^[ \t]*\1[ \t]*\r?$/gm

export function isSectionCover(path: unknown): path is string {
  return typeof path === 'string' && /^_\/[^/\\:?%#]+\.(?:png|webp|jpe?g)$/i.test(path)
}

export function attachmentPath(raw: string) {
  try {
    const path = decodeURIComponent(raw)
    if (!/\.(?:gpx|kml|pdf|txt|html|png|jpe?g|webp|gif|svg)$/i.test(path) || /[\\:?#]/.test(path))
      return
    if (path.split('/').every(part => !!part && !part.startsWith('.')))
      return path
  }
  catch {}
}

export async function collectNoteMedia(content: string): Promise<Set<string>> {
  const paths = new Set<string>()
  const prose = content.replace(/^`{3}[^\n]*\n[\s\S]*?^`{3}[ \t]*\r?$|`+[^`\n]+`+/gm, '')
  for (const [, raw] of prose.matchAll(attachments)) {
    const path = attachmentPath(raw)
    if (path)
      paths.add(path)
  }

  for (const [, image, wiki, html] of prose.matchAll(imageLinks)) {
    try {
      const path = decodeURIComponent((image || wiki || html).trim())
      if (path && !/^(?:[\w+.-]+:|\/\/)/.test(path) && !path.split('/').includes('..'))
        paths.add(path)
    }
    catch {}
  }

  if (content.includes('gallery')) {
    const { parseGallery } = await import('./parse-gallery')
    for (const [, , source] of content.matchAll(galleries)) {
      for (const name of parseGallery(source)?.images ?? [])
        paths.add(`_/${name.split('/').at(-1)}`)
    }
  }
  return paths
}
