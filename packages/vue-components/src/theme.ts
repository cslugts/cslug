/** Light or dark, chosen by the person (`<ThemeToggle>`), remembered in localStorage; else the system's. */
export type Theme = 'light' | 'dark'

const KEY = 'cs-theme'

/** The theme the person chose, or null (follow the system). */
export function storedTheme(): Theme | null {
  try {
    const value = localStorage.getItem(KEY)
    return value === 'light' || value === 'dark' ? value : null
  } catch {
    return null
  }
}

/** Put the stored choice on `<html data-theme>` (the inline `<ThemeScript>` does this before the page paints). */
export function applyStoredTheme(): void {
  const theme = storedTheme()
  if (theme) document.documentElement.dataset.theme = theme
}

/** Switch between light and dark (starting from what is shown now) and remember it. */
export function toggleTheme(): Theme {
  const root = document.documentElement
  const current: Theme =
    (root.dataset.theme as Theme | undefined) ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
  const next: Theme = current === 'dark' ? 'light' : 'dark'
  root.dataset.theme = next
  try {
    localStorage.setItem(KEY, next)
  } catch {
    // private mode: the choice lasts for this page only
  }
  return next
}
