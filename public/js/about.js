export function initAbout() {
  for (const term of document.querySelectorAll('.about-body li em')) {
    if (term.textContent !== 'INTP') continue
    const trigger = document.createElement('button')
    trigger.type = 'button'
    trigger.className = 'personality'
    trigger.textContent = term.textContent
    const hint = document.createElement('span')
    hint.textContent = '内向 · 直觉 · 思考 · 感知'
    trigger.append(hint)
    trigger.addEventListener('click', () => trigger.focus())
    trigger.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') trigger.blur()
    })
    term.replaceWith(trigger)
  }
}
