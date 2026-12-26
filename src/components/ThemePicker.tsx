import type React from 'react';
import { useApp } from '../context/AppContext';
import { ACCENTS, useTheme } from '../context/ThemeContext';
import type { AccentKey, ThemeMode } from '../types/models';

const THEME_MODES: Array<[ThemeMode, string]> = [
  ['default', 'По умолчанию'],
  ['auto', 'Как на устройстве'],
  ['light', 'Светлая'],
  ['dark', 'Тёмная'],
];

function swatchTextColor(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const lum = 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
  return lum > 0.45 ? '#161615' : '#ffffff';
}

export function ThemePicker() {
  const { me, writeDoc } = useApp();
  const { pref, effectiveDark, setPref } = useTheme();

  const persist = me
    ? async (full: { theme: ThemeMode; accent: AccentKey }) => {
        await writeDoc('update', 'members', me.id, {
          theme: full.theme,
          accent: full.accent,
        });
      }
    : undefined;

  return (
    <div id="thm">
      <label>Цветовая тема</label>
      <div className="row" style={{ margin: '6px 0 12px' }}>
        {THEME_MODES.map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={pref.theme === key ? 'on' : ''}
            data-a="thm"
            data-v={key}
            onClick={() => void setPref({ theme: key }, persist)}
          >
            {label}
          </button>
        ))}
      </div>
      <label>Цвет элементов</label>
      <div className="row" style={{ margin: '6px 0 12px' }}>
        {(Object.entries(ACCENTS) as Array<[AccentKey, [string, string, string]]>).map(
          ([key, [label, light, dark]]) => {
            const color = effectiveDark ? dark : light;
            const onColor = swatchTextColor(color);
            return (
              <button
                key={key}
                type="button"
                className={`sw ${pref.accent === key ? 'on' : ''}`}
                data-a="acc"
                data-v={key}
                title={label}
                aria-label={label}
                style={
                  {
                    '--sc': color,
                    '--sc-on': onColor,
                  } as React.CSSProperties
                }
                onClick={() => void setPref({ accent: key }, persist)}
              >
                <i style={{ background: color }} />
              </button>
            );
          },
        )}
      </div>
    </div>
  );
}
