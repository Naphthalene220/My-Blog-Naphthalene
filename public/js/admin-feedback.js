export function showFeedback(element, message, kind = 'ok') {
  element.textContent = message
  for (const state of ['ok', 'err', 'busy']) element.classList.toggle(`is-${state}`, state === kind)
}

export async function readAdminResponse(response) {
  if (response.redirected || response.status === 401) throw new Error('登录已过期，请刷新页面后重试')
  let data
  try {
    data = await response.json()
  } catch {
    throw new Error('未能读取服务器响应，请重试')
  }
  if (!response.ok) throw new Error(data.error === 'invalid_csrf_token' ? '页面已过期，请刷新后重试' : data.error || '操作失败，请重试')
  return data
}

export function protectEdits(readSnapshot) {
  let saved = readSnapshot()
  let busy = false
  const isDirty = () => saved !== readSnapshot()
  window.addEventListener('beforeunload', (event) => {
    if (!busy && !isDirty()) return
    event.preventDefault()
    event.returnValue = ''
  })
  return {
    isDirty,
    snapshot: readSnapshot,
    markSaved: (snapshot) => { saved = snapshot },
    setBusy: (value) => { busy = value },
  }
}
