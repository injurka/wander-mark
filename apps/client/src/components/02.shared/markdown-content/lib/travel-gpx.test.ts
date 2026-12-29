import { describe, expect, it } from 'vitest'
import { parseTrack, trackGeometry } from './travel-gpx'

describe('offline GPX preview', () => {
  it('keeps segments separate and excludes gaps from distance', () => {
    const { lines, points, total } = trackGeometry([
      [[0, 0], [0, 1]],
      [[30, 2], [31, 2]],
    ])
    expect(lines).toHaveLength(2)
    expect(total).toBeCloseTo(222.39, 2)
    expect(points[1].km).toBe(points[2].km)
    expect(points[3].y).toBeLessThan(points[2].y)
    expect(points[3].km).toBe(total)
  })

  it('preserves a closed track and fits it within the SVG', () => {
    const { points, total } = trackGeometry([[[55, 37], [55.1, 37.2], [55, 37]]])
    expect(total).toBeGreaterThan(0)
    expect(points.at(-1)).toMatchObject({ x: points[0].x, y: points[0].y })
    expect(points.every(({ x, y }) => x >= 20 && x <= 460 && y >= 20 && y <= 212)).toBe(true)
  })

  it('uses the short crossing at the international date line', () => {
    const { points, total } = trackGeometry([[[0, 179.9], [0, -179.9]]])
    expect(total).toBeCloseTo(22.239, 2)
    expect(points[0].x).toBeLessThan(points[1].x)
  })

  it('rejects external entities before loading XML', () => {
    expect(() => parseTrack('<!DOCTYPE gpx><gpx/>')).toThrow('Unexpected XML declaration')
    expect(() => parseTrack('<!ENTITY test "x">')).toThrow('Unexpected XML declaration')
  })

  it('does not draw broken, degenerate or oversized tracks', () => {
    expect(() => trackGeometry([])).toThrow()
    expect(() => trackGeometry([[[1, 2], [1, 2]]])).toThrow()
    expect(() => trackGeometry([[[91, 0], [0, 0]]])).toThrow()
    expect(() => trackGeometry([[[0, 181], [0, 0]]])).toThrow()
    expect(() => trackGeometry([[[Number.NaN, 0], [0, 0]]])).toThrow()
    expect(() => trackGeometry([Array.from({ length: 30001 }, (_, i) => [0, i / 1000])])).toThrow()
  })
})
