export type ThemeMode = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'planposter_theme';
export const THEME_EVENT_NAME = 'planposter-theme-change';

export function getActiveTheme(): ThemeMode {
  if (typeof document === 'undefined') return 'light';
  if (document.documentElement.classList.contains('dark')) return 'dark';
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function setAppTheme(nextTheme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.add('theme-transitioning');
  root.classList.toggle('dark', nextTheme === 'dark');
  root.setAttribute('data-theme', nextTheme);
  root.style.colorScheme = nextTheme;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
  } catch {}
  window.dispatchEvent(new CustomEvent<ThemeMode>(THEME_EVENT_NAME, { detail: nextTheme }));
  window.setTimeout(() => {
    root.classList.remove('theme-transitioning');
  }, 320);
}
