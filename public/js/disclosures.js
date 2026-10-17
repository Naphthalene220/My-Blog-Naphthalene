// 同一个原生 details：桌面展开、窄屏收起，关闭 JavaScript 时仍可操作。
export function initDisclosures() {
  for (const panel of document.querySelectorAll('details[data-collapse-at]')) {
    const media = window.matchMedia(`(max-width: ${panel.dataset.collapseAt}px)`)
    const update = () => { panel.open = !media.matches }
    update()
    media.addEventListener('change', update)
  }
}
