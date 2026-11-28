export type Theme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'bolkhata-theme';

const THEME_COLORS: Record<Theme, string> = {
  light: '#4f46e5',
  dark: '#0f172a',
};

/** Saved choice first, otherwise follow the device's light/dark setting. */
export function getInitialTheme(): Theme {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // localStorage unavailable (private mode etc.)
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** Applies the theme to <html> and the PWA status-bar colour, and remembers it. */
export function applyTheme(theme: Theme, persist = true): void {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', theme === 'dark');
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[theme]);
  if (!persist) return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // ignore
  }
}
