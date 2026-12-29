import busIcon from '@iconify-icons/mdi/bus'
import metroIcon from '@iconify-icons/mdi/subway-variant'
import transferIcon from '@iconify-icons/mdi/transfer'
import walkIcon from '@iconify-icons/mdi/walk'
import { escapeHtml } from 'markdown-it/lib/common/utils.mjs'
import { parse } from 'yaml'
import { matchMetroPath, metroMinutes, renderMetroMap } from './travel-metro'

function icon(data: { body: string }) {
  return `<svg class="travel-transport-icon" aria-hidden="true" viewBox="0 0 24 24">${data.body}</svg>`
}

function field(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function parseRoute(row: Record<string, unknown>, metro: boolean) {
  const from = field(row.from)
  const to = field(row.to)
  const line = field(metro ? row.line : row.route)
  if (!from || !to || !line)
    return

  const code = field(row.code)
  const stops = field(row.stops)
  const color = field(row.color)
  const path = metro ? matchMetroPath({ from, to, code, line, stops }) : undefined
  const accent = /^#[\da-f]{3}(?:[\da-f]{3})?$/i.test(color) ? color : path?.color || (metro ? '#377ac7' : '#db8514')
  return {
    from: escapeHtml(from),
    to: escapeHtml(to),
    code: escapeHtml(code),
    line: escapeHtml(line),
    direction: escapeHtml(field(row.direction)),
    operator: escapeHtml(field(row.operator)),
    walk: escapeHtml(field(row.walk)),
    stops,
    accent,
    path: path && { ...path, color: accent },
  }
}

type Route = NonNullable<ReturnType<typeof parseRoute>>

const plural = new Intl.PluralRules('ru')
function formatStops(count: number, metro: boolean) {
  const noun = plural.select(count)
  if (metro)
    return `${count} ${noun === 'one' ? 'станция' : noun === 'few' ? 'станции' : 'станций'}`
  return `${count} ${noun === 'one' ? 'остановка' : noun === 'few' ? 'остановки' : 'остановок'}`
}

function stopDetails({ path, stops }: Route, metro: boolean) {
  if (!path)
    return /^\d+$/.test(stops) ? formatStops(Number(stops), metro) : escapeHtml(stops)

  const summary = `${formatStops(path.stations.length - 1, true)} · ≈ ${metroMinutes(path)} мин`
  if (path.stations.length === 2)
    return summary

  const list = path.stations.slice(1, -1).map(([name]) => `<li>${escapeHtml(name)}</li>`).join('')
  return `<details class="travel-stops"><summary>${summary}</summary><ol aria-label="Промежуточные станции">${list}</ol></details>`
}

function renderRide(route: Route, index: number, metro: boolean) {
  const { from, to, line, code, accent, direction, operator, walk } = route
  return `<div class="travel-ride" style="--ride-color:${accent}">
    <div class="travel-line">
      ${code ? `<span>${code}</span>` : ''}
      ${line !== code && (!code || line !== `${from} → ${to}`) ? `<strong>${line}</strong>` : ''}
      ${operator ? `<span>${operator}</span>` : ''}
    </div>
    <div class="travel-station"><span>${index + 1}</span>${from}</div>
    <div class="travel-leg">
      ${direction ? `<div>В сторону «${direction}»</div>` : ''}
      ${stopDetails(route, metro)}
      ${walk && walk !== '—' ? `<div class="travel-walk">${icon(walkIcon)} ${walk}</div>` : ''}
    </div>
    <div class="travel-station"><span>${index + 2}</span>${to}</div>
  </div>`
}

export function renderTransport(source: string): string | undefined {
  let data
  try {
    // All scalars are text in the Obsidian plugin. Preserve route codes like 007.
    data = parse(source, { schema: 'failsafe', maxAliasCount: 0, logLevel: 'error' })
  }
  catch {
    return
  }
  const type = field(data?.type).toLowerCase()
  if ((type !== 'metro' && type !== 'bus') || !Array.isArray(data.routes) || !data.routes.length)
    return

  const metro = type === 'metro'
  const routes: Route[] = []
  for (const row of data.routes) {
    const route = row && parseRoute(row, metro)
    if (!route)
      return
    routes.push(route)
  }

  const title = escapeHtml(field(data.title))
  const subtitle = escapeHtml(field(data.subtitle))
  const label = metro ? 'Метро' : 'Автобус'
  const transfer = `<div class="travel-transfer">${icon(transferIcon)} Пересадка</div>`
  const rides = routes.map((route, i) => renderRide(route, i, metro)).join(transfer)
  const paths = routes.flatMap(route => route.path ? [route.path] : [])
  const map = paths.length === routes.length && paths.every(path => path.city === paths[0].city)
    ? renderMetroMap(paths, field(data.showMap).toLowerCase() === 'true')
    : ''

  return `<section class="travel-transport" aria-label="${label}">
    <header>${icon(metro ? metroIcon : busIcon)}<strong>${title || label}</strong>${subtitle ? `<span>${subtitle}</span>` : ''}</header>
    <div class="travel-journey"><div>${rides}</div>${map}</div>
  </section>\n`
}
