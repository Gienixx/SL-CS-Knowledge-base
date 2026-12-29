// A fresh navigation loads normally. Restored pages and returning tabs
// revalidate once visible, with concurrent refresh events sharing one read.
export function refreshEmployeeDisplay(load) {
  let pending
  function refresh() {
    if (document.hidden || pending) return pending
    pending = Promise.resolve().then(load).finally(() => { pending = undefined })
    return pending
  }
  document.addEventListener('visibilitychange', refresh)
  window.addEventListener('pageshow', event => {
    if (event.persisted) refresh()
  })
  return refresh
}
