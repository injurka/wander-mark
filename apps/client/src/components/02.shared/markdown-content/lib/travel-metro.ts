import { escapeHtml } from 'markdown-it/lib/common/utils.mjs'
import catalogue from '../../../../assets/travel-metro.json'

type Station = [name: string, latitude: number, longitude: number]
interface MetroPath {
  city: string
  color: string
  stations: Station[]
}
interface MetroLine extends MetroPath {
  code: string
  name: string
  circular: boolean
  oneWay: boolean
}

function normalize(name: string) {
  return name.normalize('NFKC').toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, '')
}

// Match both name and code when supplied. Codes like 219 and M20 repeat across cities.
function stationIndex(stations: Station[], input: string) {
  const code = input.match(/\(([a-z]{0,3}\d+[a-z]?(?:-\d+)?)\)$/i)?.[1]?.toUpperCase()
  const name = normalize(input.replace(/\([^()]*\)/g, ''))
    .replace(/station$/, '')
    .replace('chiangkaishek', 'cks')
    .replace(/^airportnorth$/, 'airportn')
  const matches = stations.flatMap(([label], index) => {
    if (code && !label.toUpperCase().split(/[\s()/]+/).includes(code))
      return []
    const aliases = label.replace(/\([^()]*\)/g, '').replace(/^[a-z]{0,3}\d+[a-z]?\s+/i, '').split('·')
    const match = aliases.some(alias => normalize(alias).replace(/station$/, '') === name)
    return match && name ? [index] : []
  })
  return matches.length === 1 ? matches[0] : -1
}

function segment(line: MetroLine, from: number, to: number) {
  if (!line.circular) {
    const path = line.stations.slice(Math.min(from, to), Math.max(from, to) + 1)
    return from < to ? path : path.reverse()
  }

  const size = line.stations.length
  const forward = (to - from + size) % size
  const step = line.oneWay || forward <= size - forward ? 1 : -1
  const length = (step === 1 ? forward : size - forward) + 1
  return Array.from({ length }, (_, i) => line.stations[(from + step * i + size) % size])
}

export function matchMetroPath(route: { from: string, to: string, code: string, line: string, stops: string }): MetroPath | undefined {
  const name = normalize(route.line).replace(/line|линия/g, '')
  let result: MetroPath | undefined
  for (const line of catalogue as MetroLine[]) {
    // The airport branch is numbered 3A in the Guangzhou catalogue.
    const airportBranch = line.code === '3A' && name === '3northextension'
    const sameName = normalize(line.name).replace(/line|линия/g, '') === name
    if (!airportBranch && !sameName && (!route.code || line.code.toUpperCase() !== route.code.toUpperCase()))
      continue
    const start = stationIndex(line.stations, route.from)
    if (start < 0)
      continue
    const end = stationIndex(line.stations, route.to)
    if (end < 0 || start === end)
      continue
    const stations = segment(line, start, end)
    if (route.stops && Number(route.stops) !== stations.length - 1)
      continue
    // Several branches can share the same track. Never guess between distinct routes.
    if (result) {
      const previous = result.stations
      if (result.city !== line.city || previous.length !== stations.length || stations.some(([label], i) => label !== previous[i][0]))
        return
    }
    result = { city: line.city, color: line.color, stations }
  }
  return result
}

// Trip Scheduler estimates a running speed by segment length, plus 30 seconds per stop.
export function metroMinutes(path: MetroPath) {
  let minutes = 0
  for (let i = 1; i < path.stations.length; i++) {
    const [, lat, lon] = path.stations[i]
    const [, prevLat, prevLon] = path.stations[i - 1]
    const km = 111.195 * Math.hypot(lat - prevLat, (lon - prevLon) * Math.cos((lat + prevLat) * Math.PI / 360))
    const speed = km >= 5 ? 80 : km >= 2 ? 55 : 40
    minutes += Math.max(1, km * 60 / speed + 0.5)
  }
  return Math.round(minutes)
}

// Local projection for a single city. No map tiles, no external requests.
export function renderMetroMap(paths: MetroPath[], open: boolean) {
  const stations = paths.flatMap(path => path.stations)
  const lats = stations.map(s => s[1])
  const lons = stations.map(s => s[2])
  const lat = (Math.min(...lats) + Math.max(...lats)) / 2
  const lon = (Math.min(...lons) + Math.max(...lons)) / 2
  const height = Math.max(...lats) - Math.min(...lats)
  const k = Math.cos(lat * Math.PI / 180)
  const scale = Math.min(440 / ((Math.max(...lons) - Math.min(...lons)) * k), 190 / height)
  if (!Number.isFinite(scale))
    return ''
  const viewHeight = Math.max(100, Math.round(height * scale) + 40)
  const project = ([label, y, x]: Station) => ({
    x: Math.round(240 + (x - lon) * k * scale),
    y: Math.round(viewHeight / 2 - (y - lat) * scale),
    title: escapeHtml(label),
  })
  const segments = paths.map(({ stations, color }) => {
    const points = stations.map(project)
    const coords = points.map(p => `${p.x},${p.y}`).join(' ')
    const stops = points.map(p => `<circle cx="${p.x}" cy="${p.y}" r="3.5"><title>${p.title}</title></circle>`).join('')
    return `<g stroke="${color}" stroke-width="2.5"><polyline points="${coords}" stroke-width="5" stroke-linejoin="round" fill="none"/>${stops}</g>`
  })
  const transfers = paths.slice(1).map((path, i) => {
    const start = project(paths[i].stations.at(-1)!)
    const end = project(path.stations[0])
    return `<line x1="${start.x}" y1="${start.y}" x2="${end.x}" y2="${end.y}" stroke="currentColor" stroke-width="2" stroke-dasharray="3 3"/>`
  })
  const markers = [stations[0], ...paths.map(path => path.stations.at(-1)!)].map((station, index) => {
    const p = project(station)
    return `<g transform="translate(${p.x} ${p.y})"><title>${p.title}</title><circle r="12"/><text y="5" text-anchor="middle">${index + 1}</text></g>`
  })
  const city = escapeHtml(paths[0].city)
  const credits = new URL('../../../../assets/travel-metro-sources.txt', import.meta.url)
  return `<details class="travel-metro-map"${open ? ' open' : ''}>
    <summary>Схема маршрута · ${city}</summary>
    <svg role="img" aria-label="Схема маршрута метро, ${city}" viewBox="0 0 480 ${viewHeight}">
      ${segments.join('')}${transfers.join('')}<g class="travel-metro-points">${markers.join('')}</g>
    </svg>
    <a target="_blank" rel="noopener noreferrer" href="${escapeHtml(credits.href)}">Источники данных</a>
  </details>`
}
