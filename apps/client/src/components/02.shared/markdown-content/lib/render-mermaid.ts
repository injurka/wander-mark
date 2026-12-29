let nextId = 0

// Mermaid treats colons in section names as events, and unquoted parentheses
// in edge labels as node delimiters. Keep the note itself unchanged.
export function normalizeDiagram(source: string) {
  const code = source.trim()
  if (/^timeline\b/.test(code))
    return code.replace(/^[ \t]*section[ \t].+$/gm, title => title.replaceAll(':', '#58;'))

  if (/^(?:graph|flowchart)\b/.test(code))
    return code.replace(/>\|([^|"\n]+)\|/g, (label, text: string) => text.includes('(') ? `>|"${text}"|` : label)

  return code
}

function diagramColors(body: HTMLElement, dark: boolean) {
  // Resolve the theme now so the standalone SVG has the same colors in zoom and export.
  const style = getComputedStyle(body)
  const foreground = style.getPropertyValue('--fg-primary-color').trim()
  const accent = style.getPropertyValue('--fg-accent-color').trim()
  const surface = style.getPropertyValue('--bg-secondary-color').trim()
  const colors = dark
    ? ['#714421', '#215470', '#225a48', '#5c4174', '#6b541d', '#793951', '#335070', '#535d31', '#624647', '#274f56', '#433861', '#4e4b53']
    : ['#ffc9a9', '#a8d7e9', '#a3dec8', '#d2bbef', '#f9d986', '#f4b1c7', '#a8bbee', '#cedc91', '#d9b8ad', '#80d4da', '#cca8ce', '#bfc3cf']

  const palette: Record<string, string> = {}
  colors.forEach((color, i) => {
    palette[`cScale${i}`] = color
    palette[`cScaleLabel${i}`] = foreground
    palette[`pie${i + 1}`] = color
  })

  return {
    ...palette,
    git0: accent,
    gitBranchLabel0: dark ? surface : '#191419',
    mainBkg: surface,
    nodeBorder: accent,
    defaultLinkColor: accent,
    edgeLabelBackground: surface,
    pieSectionTextColor: dark ? '#fff' : foreground,
    pieTitleTextSize: '19px',
    pieStrokeColor: surface,
    pieOuterStrokeColor: surface,
    pieOpacity: '1',
  }
}

export async function renderMermaid(body: HTMLElement, dark: boolean): Promise<void> {
  const blocks = body.querySelectorAll<HTMLElement>('.mermaid:not([data-processed])')
  if (!blocks.length)
    return

  try {
    const { default: mermaid } = await import('mermaid')
    mermaid.initialize({
      startOnLoad: false,
      suppressErrorRendering: true,
      securityLevel: 'strict',
      theme: dark ? 'dark' : 'default',
      themeVariables: diagramColors(body, dark),
      fontFamily: 'Inter, Arial, sans-serif',
      timeline: { padding: 18, leftMargin: 20 },
    })

    for (const block of blocks) {
      if (!block.isConnected)
        continue
      try {
        const { svg, diagramType } = await mermaid.render(`wm-diagram-${++nextId}`, normalizeDiagram(block.textContent ?? ''))
        block.innerHTML = svg
        const diagram = block.querySelector('svg')
        if (diagram) {
          const box = diagram.viewBox.baseVal
          block.style.setProperty('--diagram-width', `${box.width}px`)
          block.dataset.processed = 'true'

          // Keep the title in view at the beginning of a long, scrollable timeline.
          if (diagramType === 'timeline') {
            const title = diagram.querySelector(':scope > text')
            title?.setAttribute('x', String(box.x + 18))
            title?.setAttribute('text-anchor', 'start')
            title?.setAttribute('font-size', '21px')
          }
          if (diagramType === 'mindmap')
            block.scrollLeft = (block.scrollWidth - block.clientWidth) / 2
        }
      }
      catch {
        // Leave the original, escaped source visible if this particular diagram is invalid.
        block.classList.remove('mermaid')
      }
    }
  }
  catch {
    // When the renderer is unavailable offline, continue with images and other article tools.
    blocks.forEach(block => block.classList.remove('mermaid'))
  }
}
