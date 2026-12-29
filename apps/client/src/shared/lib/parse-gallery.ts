import { parse } from 'yaml'

export const imageExtension = /\.(?:png|jpe?g|gif|webp|svg|avif|bmp)$/i

export function parseGallery(source: string): { title: string, images: string[] } | undefined {
  // The Obsidian plugin allows unindented and tab-indented lines in images: [...].
  const normalized = source.split('\n').map((line) => {
    const text = line.trim()
    return /^(?:images|title):/.test(text) ? text : `  ${text}`
  }).join('\n')

  try {
    const gallery = parse(normalized, { maxAliasCount: 0, logLevel: 'error' })
    const title = gallery?.title ?? ''
    if (typeof title !== 'string')
      return
    const paths = Array.isArray(gallery?.images) ? gallery.images : [gallery?.images]
    const images = new Set<string>()
    for (const path of paths) {
      if (typeof path !== 'string')
        return
      const file = path.trim().replace(/^\.\//, '')
      if (!imageExtension.test(file) || /[:\\?#\p{Cc}\p{Cs}]/u.test(file)
        || file.split('/').some(part => !part || part.startsWith('.'))) {
        return
      }
      images.add(file)
    }
    return images.size ? { title, images: [...images] } : undefined
  }
  catch {
    // Let the reader show the original fence instead of dropping the rest of the note.
    return undefined
  }
}
