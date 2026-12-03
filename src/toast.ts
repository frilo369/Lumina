let timer: number | undefined

export function notify(message: string, success = false) {
  let toast = document.getElementById('toast')
  if (!toast) {
    toast = document.createElement('div')
    toast.id = 'toast'
    toast.setAttribute('role', 'status')
    document.body.append(toast)
  }
  toast.textContent = message
  toast.className = success ? 'toast successful' : 'toast'
  window.clearTimeout(timer)
  const messageNode = toast
  timer = window.setTimeout(() => { messageNode.className = 'toast hidden' }, 4500)
}
