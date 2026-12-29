type Coordinate = [latitude: number, longitude: number]
const degrees = Math.PI / 180
const byteLimit = 4 * 1024 * 1024

// Never load map tiles or pass the track to a third party.
async function readTrack(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(20000), referrerPolicy: 'no-referrer' })
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > byteLimit) {
    await response.body?.cancel()
    throw new Error('GPX unavailable')
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array<ArrayBuffer>[] = []
  let size = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done)
      break
    size += value.byteLength
    if (size > byteLimit) {
      await reader.cancel()
      throw new Error('GPX too large')
    }
    chunks.push(value)
  }
  return new Blob(chunks, { type: 'application/gpx+xml' })
}

export function parseTrack(xml: string): Coordinate[][] {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml))
    throw new Error('Unexpected XML declaration')

  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  const root = doc.documentElement
  if (root.localName !== 'gpx' || doc.querySelector('parsererror'))
    throw new Error('Invalid GPX')
  const segments = root.getElementsByTagNameNS(root.namespaceURI, 'trkseg')
  const routes = segments.length ? segments : root.getElementsByTagNameNS(root.namespaceURI, 'rte')
  const tag = segments.length ? 'trkpt' : 'rtept'
  return Array.from(routes, (segment) => {
    return Array.from(segment.children).filter(point => point.localName === tag && point.namespaceURI === root.namespaceURI).map((point): Coordinate => {
      const lat = point.getAttribute('lat')?.trim()
      const lon = point.getAttribute('lon')?.trim()
      if (!lat || !lon)
        throw new Error('Missing GPX coordinates')
      return [Number(lat), Number(lon)]
    })
  })
}

export function trackGeometry(segments: Coordinate[][]) {
  let total = 0
  let lastLon = 0
  let count = 0
  const tracks = segments.map(segment => segment.map(([lat, lon], i) => {
    if (++count > 30000 || !Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lon) || Math.abs(lon) > 180)
      throw new Error('Invalid GPX track')

    // Unwrap across the date line. Do not count jumps between disjoint segments.
    const delta = ((lon - lastLon + 180) % 360 + 360) % 360 - 180
    lastLon += delta
    if (i > 0) {
      const prevLat = segment[i - 1][0]
      const a = Math.sin((lat - prevLat) * degrees / 2) ** 2
        + Math.cos(lat * degrees) * Math.cos(prevLat * degrees) * Math.sin(delta * degrees / 2) ** 2
      total += 12742 * Math.asin(Math.min(1, Math.sqrt(a)))
    }
    return { x: lastLon, y: lat, km: total }
  })).filter(segment => segment.length >= 2)

  const points = tracks.flat()
  if (!points.length || total <= 0)
    throw new Error('Empty GPX track')

  const lats = points.map(p => p.y)
  const lons = points.map(p => p.x)
  const lat = (Math.min(...lats) + Math.max(...lats)) / 2
  const lon = (Math.min(...lons) + Math.max(...lons)) / 2
  const k = Math.cos(lat * degrees)
  const scale = Math.min(440 / (k * (Math.max(...lons) - Math.min(...lons))), 192 / (Math.max(...lats) - Math.min(...lats)))
  if (!Number.isFinite(scale))
    throw new Error('Invalid GPX projection')
  for (const point of points) {
    point.x = Math.round(240 + (point.x - lon) * k * scale)
    point.y = Math.round(116 - (point.y - lat) * scale)
  }
  const lines = tracks.map(track => track.map(p => `${p.x},${p.y}`).join(' '))
  return { lines, points, total }
}

function distance(km: number) {
  return km < 1 ? `${Math.round(km * 1000)} м` : `${km.toFixed(1).replace('.', ',')} км`
}

function renderTrack(container: HTMLElement, xml: string) {
  const { lines, points, total } = trackGeometry(parseTrack(xml))
  const start = points[0]
  const end = points.at(-1)!
  // Only projected numeric coordinates go into SVG. GPX labels and links are untrusted.
  container.innerHTML = `
    <div class="track-legend"><span>Старт</span><span>Финиш</span><strong>${distance(total)}</strong></div>
    <svg role="img" aria-label="Схема трека" viewBox="0 0 480 232">
      ${lines.map(points => `<polyline points="${points}"/>`).join('')}
      <rect x="${end.x - 10}" y="${end.y - 10}" width="20" height="20" rx="3"/>
      <circle cx="${start.x}" cy="${start.y}" r="7"/>
      <circle class="track-cursor" r="13"/>
    </svg>
    <label><input type="range" min="0" max="1000" value="0" aria-label="Положение на маршруте"><output></output></label>`
  const marker = container.querySelector('.track-cursor')!
  const slider = container.querySelector('input')!
  const output = container.querySelector('output')!
  function move() {
    const km = total * slider.valueAsNumber / 1000
    const index = points.findIndex(p => p.km >= km)
    const b = points[index] ?? end
    const a = points[index - 1] ?? b
    const t = b.km === a.km ? 0 : (km - a.km) / (b.km - a.km)
    marker.setAttribute('cx', String(a.x + (b.x - a.x) * t))
    marker.setAttribute('cy', String(a.y + (b.y - a.y) * t))
    output.value = distance(km)
    slider.setAttribute('aria-valuetext', output.value)
  }
  slider.oninput = move
  move()
}

export function setupTrack(link: HTMLAnchorElement) {
  const url = link.href
  if (!/^(?:https?:|blob:|data:(?:application\/(?:gpx\+xml|xml|octet-stream)|text\/xml)?[;,])/i.test(url))
    return
  const details = document.createElement('details')
  details.className = 'travel-gpx'
  const summary = document.createElement('summary')
  summary.textContent = link.textContent?.trim() || 'Маршрут'
  const panel = document.createElement('div')
  const footer = document.createElement('div')
  footer.className = 'track-footer'
  link.replaceWith(details)
  link.textContent = 'Скачать GPX'
  link.download ||= 'route.gpx'
  link.target = '_blank'
  link.rel = 'noopener noreferrer'
  link.addEventListener('click', event => event.stopPropagation())
  footer.append(link)
  details.append(summary, panel, footer)
  let started = false
  details.ontoggle = async () => {
    if (!details.open || started)
      return
    started = true
    panel.textContent = 'Загрузка трека…'
    try {
      const blob = await readTrack(url)
      const xml = await blob.text()
      renderTrack(panel, xml)
      if (/OpenStreetMap/i.test(xml))
        footer.insertAdjacentHTML('beforeend', '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a>')
      // Cross-origin anchors can ignore download. Reuse the GPX already in memory.
      link.onclick = () => {
        const local = URL.createObjectURL(blob)
        link.href = local
        setTimeout(() => {
          URL.revokeObjectURL(local)
          link.href = url
        }, 1000)
      }
    }
    catch {
      panel.textContent = 'Схема недоступна. Закройте и откройте трек, чтобы повторить.'
      started = false
    }
  }
}
