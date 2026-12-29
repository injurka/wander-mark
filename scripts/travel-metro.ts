// bun scripts/travel-metro.ts ../trip-scheduler
// Build the reader's offline catalogue from public transit data, never from a vault.
import { readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const folder = path.resolve(process.argv[2] || '../trip-scheduler', 'tools/metro-import')
const data = path.join(folder, 'data')
const files = (await readdir(data)).filter(file => file.endsWith('.json')).sort()
if (!files.length)
  throw new Error('Empty metro catalogue')

const lines = []
for (const file of files) {
  const system = JSON.parse(await readFile(path.join(data, file), 'utf8'))
  for (const line of system.lines) {
    const stations = line.stations.map(({ name, latitude, longitude }: { name: string, latitude: number, longitude: number }) => {
      if (!name || !Number.isFinite(latitude) || !Number.isFinite(longitude))
        throw new Error(`Incomplete station in ${file}`)
      return [name, latitude, longitude]
    })
    lines.push(JSON.stringify({
      city: system.city,
      name: line.name,
      code: line.lineNumber || '',
      color: line.color,
      circular: !!line.isCircular,
      oneWay: line.id === 'kr-seoul-line-6-eungam',
      stations,
    }))
  }
}

await writeFile(new URL('../apps/client/src/assets/travel-metro.json', import.meta.url), `[\n${lines.join(',\n')}\n]\n`)
console.log(`${files.length} systems, ${lines.length} lines. Review travel-metro-sources.txt for any attribution changes.`)
