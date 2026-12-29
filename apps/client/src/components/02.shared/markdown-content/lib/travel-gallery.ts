import MarkdownIt from 'markdown-it'
import { imageExtension, parseGallery } from '../../../../shared/lib/parse-gallery'

// Captions often use *emphasis*. Don't allow links, HTML or images in them.
const caption = new MarkdownIt('zero').enable('emphasis')
const { escapeHtml } = caption.utils

export function renderGallery(source: string, imageBasePath: string): string | undefined {
  const gallery = parseGallery(source)
  if (!gallery)
    return
  const { title, images } = gallery
  const items = images.map((path, index) => {
    // The vault exporter stores images together, including nested _/day/ photos.
    const name = path.split('/').at(-1)!
    const src = escapeHtml(`${imageBasePath}_/${encodeURIComponent(name)}`)
    const alt = escapeHtml(title.replace(/\*/g, '') || name.replace(imageExtension, ''))
    return `<button type="button" class="travel-gallery-item" aria-haspopup="dialog"><img src="${src}" loading="lazy" decoding="async" alt="${alt} · ${index + 1}/${images.length}"></button>`
  })
  const heading = title ? `<figcaption><span>${caption.renderInline(title)}</span><small>${images.length} фото</small></figcaption>` : ''
  return `<figure class="travel-gallery">${heading}<div class="travel-gallery-grid" data-count="${images.length}">${items.join('')}</div></figure>\n`
}
