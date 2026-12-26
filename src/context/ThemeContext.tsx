import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { AccentKey, Member, ThemeMode } from '../types/models';

export const ACCENTS: Record<AccentKey, [label: string, light: string, dark: string]> = {
  orange: ['Оранжевая', '#b5471f', '#e8905f'],
  red: ['Красная', '#c62828', '#ef7b7b'],
  green: ['Зелёная', '#2e7d32', '#7fcf86'],
  blue: ['Синяя', '#1f5fa8', '#7fb3ea'],
  yellow: ['Жёлтая', '#a67c00', '#f0c93c'],
  teal: ['Бирюзовая', '#00796b', '#5fd0c0'],
  black: ['Чёрная', '#1f1f1f', '#d9d9d9'],
  white: ['Белая', '#707070', '#f5f5f5'],
  brown: ['Коричневая', '#7b4a2d', '#c9976f'],
};

const VALID_THEMES: ThemeMode[] = ['default', 'auto', 'light', 'dark'];

export interface ThemePref {
  theme: ThemeMode;
  accent: AccentKey;
}

function loadLocalPref(): ThemePref {
  const base: ThemePref = { theme: 'default', accent: 'orange' };
  try {
    const parsed = JSON.parse(localStorage.getItem('wl_th') || '{}') as Partial<ThemePref>;
    if (parsed.theme && VALID_THEMES.includes(parsed.theme)) {
      base.theme = parsed.theme;
    }
    if (parsed.accent && parsed.accent in ACCENTS) {
      base.accent = parsed.accent;
    }
  } catch {
    /* ignore storage errors */
  }
  return base;
}

function saveLocalPref(pref: ThemePref): void {
  try {
    localStorage.setItem('wl_th', JSON.stringify(pref));
  } catch {
    /* ignore storage errors */
  }
}

function relativeLuminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
}

function isEffectiveDark(theme: ThemeMode, systemDark: boolean): boolean {
  return theme === 'dark' || theme === 'default' || (theme === 'auto' && systemDark);
}

function setMetaThemeColor(color: string): void {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', color);
}

function applyThemeToDom(pref: ThemePref, systemDark: boolean): void {
  const root = document.documentElement;

  if (pref.theme === 'default') {
    root.setAttribute('data-theme', 'default');
    root.style.setProperty('--acc', '#efb956');
    root.style.setProperty('--chord', '#efb956');
    root.style.setProperty('--ad', '#efb956');
    root.style.setProperty('--tx', '#7d2531');
    root.style.setProperty('--on', '#7d2531');
    setMetaThemeColor('#7d2531');
    return;
  }

  const dark = isEffectiveDark(pref.theme, systemDark);
  const palette = ACCENTS[pref.accent] || ACCENTS.orange;
  const color = dark ? palette[2] : palette[1];

  if (pref.theme === 'auto') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', pref.theme);

  root.style.setProperty('--acc', color);
  root.style.setProperty('--chord', color);
  root.style.setProperty('--ad', palette[2]);
  root.style.setProperty('--tx', dark ? '#ffffff' : '#000000');
  root.style.setProperty('--on', relativeLuminance(color) > 0.45 ? '#161615' : '#ffffff');
  setMetaThemeColor(dark ? '#161615' : '#fafaf8');
}

interface ThemeContextValue {
  pref: ThemePref;
  effectiveDark: boolean;
  setPref: (
    next: Partial<ThemePref>,
    persist?: (full: ThemePref) => Promise<void>,
  ) => Promise<void>;
  syncFromMember: (member: Member | null) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [pref, setPrefState] = useState<ThemePref>(() => loadLocalPref());
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false,
  );
  const pendingRef = useRef(false);
  const prefRef = useRef(pref);
  prefRef.current = pref;

  useEffect(() => {
    applyThemeToDom(pref, systemDark);
  }, [pref, systemDark]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else mq.addListener(onChange);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', onChange);
      else mq.removeListener(onChange);
    };
  }, []);

  const setPref = useCallback(
    async (partial: Partial<ThemePref>, persist?: (full: ThemePref) => Promise<void>) => {
      const merged: ThemePref = { ...prefRef.current, ...partial };
      prefRef.current = merged;
      setPrefState(merged);
      saveLocalPref(merged);
      if (persist) {
        pendingRef.current = true;
        try {
          await persist(merged);
        } catch {
          /* keep local preference even if offline */
        } finally {
          pendingRef.current = false;
        }
      }
    },
    [],
  );

  const syncFromMember = useCallback((member: Member | null) => {
    if (!member || pendingRef.current) return;
    const mTheme: ThemeMode =
      member.theme && VALID_THEMES.includes(member.theme) ? member.theme : 'default';
    const mAccent: AccentKey = member.accent && member.accent in ACCENTS ? member.accent : 'orange';
    if (mTheme !== prefRef.current.theme || mAccent !== prefRef.current.accent) {
      const next: ThemePref = { theme: mTheme, accent: mAccent };
      prefRef.current = next;
      setPrefState(next);
      saveLocalPref(next);
    }
  }, []);

  return (
    <ThemeContext.Provider
      value={{
        pref,
        effectiveDark: isEffectiveDark(pref.theme, systemDark),
        setPref,
        syncFromMember,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
