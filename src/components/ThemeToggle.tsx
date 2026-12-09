import { Monitor, Moon, Sun } from 'lucide-react';
import { setThemePreference, toggleTheme, useTheme, type ThemePreference } from '../state/theme';

/** Compact icon toggle between Light and Dark themes for headers and the sidebar. */
export function ThemeToggle({ className = '' }: { className?: string }) {
  const { resolved } = useTheme();
  const isDark = resolved === 'dark';
  return (
    <button
      type="button"
      onClick={toggleTheme}
      className={`icon-btn h-11 w-11 ${className}`}
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      title={isDark ? 'Light theme' : 'Dark theme'}
      data-testid="theme-toggle"
    >
      {isDark ? <Sun size={19} strokeWidth={1.8} aria-hidden /> : <Moon size={19} strokeWidth={1.8} aria-hidden />}
    </button>
  );
}

const OPTIONS: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
];

/** Three-way theme selector for Settings. */
export function ThemeSegmented() {
  const { preference } = useTheme();
  return (
    <div className="inline-flex rounded-full border border-line-strong bg-ivory p-1" role="radiogroup" aria-label="Appearance theme" data-testid="theme-segmented">
      {OPTIONS.map(({ value, label, icon: Icon }) => {
        const active = preference === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => setThemePreference(value)}
            className={`inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-sm font-medium transition-colors ${
              active ? 'bg-ink text-paper' : 'text-ink-2 hover:text-ink'
            }`}
          >
            <Icon size={15} aria-hidden />
            {label}
          </button>
        );
      })}
    </div>
  );
}
