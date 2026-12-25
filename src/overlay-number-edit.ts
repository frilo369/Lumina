import { native } from './native'
import { notify } from './toast'

// Keep the real number input mounted. A trailing decimal point or minus sign
// is an intermediate edit that HTML number inputs cannot store as a value.
export function numberEditor(root: HTMLElement, submit: () => void, cancelSearch?: () => void) {
  let sequence = 0
  let edit: { token: number; capture: number; selector: string; initial: string; text: string; replace: boolean } | undefined
  const field = () => edit && root.querySelector<HTMLInputElement>(edit.selector)

  function finish(commit = true) {
    if (!edit) return
    const input = field()
    const { token, capture, initial, text } = edit
    edit = undefined
    void native.editOverlayNumber(capture, token, false).catch(() => undefined)
    if (!input) return
    input.classList.remove('is-number-edit', 'is-number-selected')
    if (input.dataset.originalPlaceholder !== undefined) {
      input.placeholder = input.dataset.originalPlaceholder
      delete input.dataset.originalPlaceholder
    }
    const valid = text !== '-' && Number.isFinite(Number(text))
    const next = !text ? (input.id === 'overlay-stack-qty' ? '1' : '') : String(Number(text))
    input.value = commit && valid ? next : initial
    if (commit && input.id === 'overlay-stack-qty' && !input.validity.valid) {
      input.value = initial
      notify('Enter a quantity from 1 to 99,999.')
      return
    }
    if (commit && input.dataset.bulkMinimum === 'ov-pc' && !input.validity.valid) {
      input.value = initial
      notify('Enter a whole number from 1 to 999,999.')
      return
    }
    if (commit && valid && input.value !== initial) input.dispatchEvent(new Event('input', { bubbles: true }))
    return input
  }

  function paint() {
    if (!edit) return
    const input = field()
    if (!input || !input.getClientRects().length || input.disabled) return finish(false)
    input.dataset.originalPlaceholder ??= input.placeholder
    input.classList.add('is-number-edit')
    input.classList.toggle('is-number-selected', edit.replace)
    const partial = edit.text === '-' || edit.text.endsWith('.')
    input.value = partial ? '' : edit.text
    input.placeholder = partial ? edit.text : input.dataset.originalPlaceholder
  }

  function open(input: HTMLInputElement, capture: number) {
    finish()
    const key = input.dataset.focusKey
    const selector = key ? 'input[data-focus-key="' + CSS.escape(key) + '"]' : '#' + CSS.escape(input.id)
    const token = ++sequence
    edit = { token, capture, selector, initial: input.value, text: input.value, replace: true }
    paint()
    if (edit) void native.editOverlayNumber(capture, token, true).catch(() => receive(token, 'unavailable'))
  }

  function receive(token: number, key: string) {
    if (!edit || edit.token !== token) return
    const input = field()
    if (!input) return finish(false)
    if (key === 'desktop') {
      finish(false)
      void native.focusOverlayInput().then(() => {
        if (sequence !== token || !input.isConnected) return native.releaseOverlayInput()
        input.focus({ preventScroll: true })
        input.select()
      }).catch(() => notify('Unable to focus the preview.'))
      return
    }
    if (key === 'unavailable') {
      finish(false)
      notify('Number keys unavailable. Click the field again or use the scroll wheel.')
      return
    }
    if (key === 'Escape') {
      finish(false)
      cancelSearch?.()
      return
    }
    if (key === 'Enter' || key === 'end') {
      finish()
      if (key === 'Enter' && input.dataset.pcPrefix === 'ov-pc') submit()
      return
    }
    let text = edit.replace ? '' : edit.text
    if (key === 'SelectAll') {
      edit.replace = true
      paint()
      return
    }
    if (key === 'Backspace') text = text.slice(0, -1)
    else if (key === 'Delete') text = ''
    else if (key === '-' && input.dataset.pcBound) text = text.startsWith('-') ? text.slice(1) : '-' + text
    else if (key === '.' && input.step !== '1' && !text.includes('.')) text += !text || text === '-' ? '0.' : '.'
    else if (/^[0-9]$/.test(key) && text.length < 15) text += key
    else return
    edit.replace = false
    edit.text = text
    paint()
  }

  function handleKey(event: KeyboardEvent) {
    if (!edit) return false
    if (event.key === 'Tab') { finish(); return false }
    if (event.altKey || event.metaKey || (event.ctrlKey && event.key.toLowerCase() !== 'a')) return false
    event.preventDefault()
    const key = event.ctrlKey && event.key.toLowerCase() === 'a' ? 'SelectAll' : event.key === ',' ? '.' : event.key
    receive(edit.token, key)
    return true
  }
  return { open, finish, paint, receive, handleKey }
}
