const time = /^\d{1,2}:\d{2}/
const task = /^\[([ x])\]\s+/i

export function decorateTravelNote(body: HTMLElement) {
  for (const item of body.querySelectorAll('li')) {
    const start = item.firstElementChild?.matches('p') ? item.firstElementChild : item
    const first = start.firstChild
    if (first instanceof HTMLElement && first.matches('strong') && time.test(first.textContent || ''))
      item.classList.add('travel-activity')

    if (first instanceof Text) {
      const match = task.exec(first.data)
      if (!match)
        continue
      const checkbox = document.createElement('input')
      checkbox.type = 'checkbox'
      checkbox.checked = match[1] !== ' '
      checkbox.disabled = true
      first.deleteData(0, match[0].length)
      item.classList.add('travel-task')
      first.before(checkbox)
    }
  }
}
