'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type Theme = 'light' | 'dark';
const KEY = 'tolley.tagent.theme';
const Context = createContext<{ theme: Theme; choose: (theme: Theme) => void } | null>(null);

export default function ThemeProvider({ initialTheme, children }: { initialTheme: Theme; children: ReactNode }) {
  const [theme, setTheme] = useState(initialTheme);

  function choose(value: Theme) {
    setTheme(value);
    document.cookie = `tagent-theme=${value}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`;
    try {
      localStorage.setItem(KEY, value);
    } catch {
      // The server cookie preserves the choice when browser storage is blocked.
    }
  }

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === KEY && (event.newValue === 'light' || event.newValue === 'dark')) {
        setTheme(event.newValue);
      }
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  return (
    <Context.Provider value={{ theme, choose }}>
      <div className="tagent-theme" data-tagent-theme={theme}>{children}</div>
    </Context.Provider>
  );
}

export function useTagentTheme() {
  return useContext(Context);
}

export function ThemeSwitch() {
  const context = useContext(Context);
  if (!context) return null;

  return (
    <div className="ta-theme-switch" role="group" aria-label="T-Agent appearance">
      {(['light', 'dark'] as const).map(mode => (
        <button key={mode} type="button" aria-pressed={context.theme === mode}
          aria-label={`${mode === 'light' ? 'Light' : 'Dark'} mode`} onClick={() => context.choose(mode)}>
          <span aria-hidden="true">{mode === 'light' ? '☀' : '☾'}</span>
          <span>{mode === 'light' ? 'Light' : 'Dark'}</span>
        </button>
      ))}
    </div>
  );
}
