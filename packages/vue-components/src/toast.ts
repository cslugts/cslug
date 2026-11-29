/**
 * Toasts raised in the browser (an island): `toast.success('Saved')`. They go into the page's `<Toaster>` (or a
 * region created on first use) and disappear after `duration` (default 5 s); hovering keeps them.
 */
export type ToastKind = 'success' | 'error' | 'warning' | 'info'
export type ToastOptions = { duration?: number; title?: string }

const ICONS: Record<ToastKind, string> = {
  success: '<path d="M20 6 9 17l-5-5"/>',
  error: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
  warning:
    '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
}

function region(): HTMLElement {
  let el = document.querySelector<HTMLElement>('.cs-toaster')
  if (!el) {
    el = document.createElement('section')
    el.className = 'cs-toaster'
    el.setAttribute('aria-live', 'polite')
    el.setAttribute('aria-label', 'Notifications')
    document.body.append(el)
  }
  return el
}

function show(kind: ToastKind, message: string, options: ToastOptions = {}): HTMLElement {
  const el = document.createElement('div')
  el.className = `cs-toast cs-toast--${kind}`
  el.setAttribute('role', kind === 'error' ? 'alert' : 'status')
  el.style.setProperty('--cs-toast-duration', `${options.duration ?? 5000}ms`)
  const svg = `<svg class="cs-toast__icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[kind]}</svg>`
  el.innerHTML = `${svg}<div class="cs-toast__content"></div><button type="button" class="cs-toast__close" aria-label="Dismiss">×</button>`
  const content = el.querySelector('.cs-toast__content') as HTMLElement
  if (options.title) {
    const title = document.createElement('p')
    title.className = 'cs-toast__title'
    title.textContent = options.title
    content.append(title)
  }
  const text = document.createElement('p')
  text.className = 'cs-toast__message'
  text.textContent = message
  content.append(text)
  el.querySelector('button')?.addEventListener('click', () => el.remove())
  el.addEventListener('animationend', (e) => {
    if (e.animationName === 'cs-toast-out') el.remove()
  })
  region().append(el)
  return el
}

export const toast = Object.assign((message: string, options?: ToastOptions) => show('info', message, options), {
  success: (message: string, options?: ToastOptions) => show('success', message, options),
  error: (message: string, options?: ToastOptions) => show('error', message, options),
  warning: (message: string, options?: ToastOptions) => show('warning', message, options),
  info: (message: string, options?: ToastOptions) => show('info', message, options),
})
