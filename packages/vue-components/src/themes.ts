/**
 * Theme presets for `cslug ui:theme <name>`: the tokens each one changes from the default (`neutral`), for light
 * and dark. The command writes them to resources/styles/theme.css, where you can keep editing them.
 */
export type ThemePreset = { light: Record<string, string>; dark: Record<string, string> }

const tinted = (hue: number, chroma: number): ThemePreset => ({
  light: {
    '--cs-primary': `oklch(0.55 ${chroma} ${hue})`,
    '--cs-primary-fg': 'oklch(0.985 0 0)',
    '--cs-ring': `oklch(0.7 ${chroma * 0.7} ${hue})`,
    '--cs-accent': `oklch(0.96 ${chroma * 0.12} ${hue})`,
    '--cs-accent-fg': `oklch(0.3 ${chroma * 0.6} ${hue})`,
  },
  dark: {
    '--cs-primary': `oklch(0.68 ${chroma} ${hue})`,
    '--cs-primary-fg': 'oklch(0.145 0 0)',
    '--cs-ring': `oklch(0.55 ${chroma * 0.7} ${hue})`,
    '--cs-accent': `oklch(0.3 ${chroma * 0.25} ${hue})`,
    '--cs-accent-fg': 'oklch(0.985 0 0)',
  },
})

const gray = (hue: number, chroma: number): ThemePreset => ({
  light: {
    '--cs-fg': `oklch(0.141 ${chroma} ${hue})`,
    '--cs-muted': `oklch(0.967 ${chroma / 4} ${hue})`,
    '--cs-muted-fg': `oklch(0.552 ${chroma} ${hue})`,
    '--cs-border': `oklch(0.92 ${chroma / 2} ${hue})`,
    '--cs-input': `oklch(0.87 ${chroma / 2} ${hue})`,
    '--cs-primary': `oklch(0.21 ${chroma} ${hue})`,
  },
  dark: {
    '--cs-bg': `oklch(0.141 ${chroma} ${hue})`,
    '--cs-surface': `oklch(0.21 ${chroma} ${hue})`,
    '--cs-muted': `oklch(0.274 ${chroma} ${hue})`,
    '--cs-muted-fg': `oklch(0.705 ${chroma} ${hue})`,
    '--cs-primary': `oklch(0.92 ${chroma / 2} ${hue})`,
  },
})

export const themes: Record<string, ThemePreset> = {
  neutral: { light: {}, dark: {} },
  zinc: gray(285.8, 0.005),
  slate: gray(257.4, 0.03),
  blue: tinted(262, 0.2),
  green: tinted(150, 0.16),
  rose: tinted(16, 0.2),
  violet: tinted(293, 0.22),
}
