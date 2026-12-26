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
            return (
              <button
                key={key}
                type="button"
                className={`sw ${pref.accent === key ? 'on' : ''}`}
                data-a="acc"
                data-v={key}
                style={{ '--sc': color } as React.CSSProperties}
                onClick={() => void setPref({ accent: key }, persist)}
              >
                <i style={{ background: color }} />
                {label}
              </button>
            );
          },
        )}
      </div>
    </div>
  );
}
