import type { Lists, Member, Service, Song, SongMode } from '../types/models';
import { isServiceVisible } from './roles';

export const KEYS = [
  'Ab', 'A', 'A#', 'Bb', 'H', 'C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#',
] as const;

export const KEY_INDEX: Record<string, number> = {
  A: 0, 'A#': 1, Bb: 1, H: 2, B: 1, C: 3, 'C#': 4, Db: 4,
  D: 5, 'D#': 6, Eb: 6, E: 7, F: 8, 'F#': 9, Gb: 9, G: 10, 'G#': 11, Ab: 11,
};

const SHARPS = ['A', 'A#', 'H', 'C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#'];
const FLATS = ['A', 'Bb', 'H', 'C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab'];

export const DEFAULT_SECTIONS = [
  'ВСТУПЛЕНИЕ',
  'КУПЛЕТ',
  'ПРЕД ПРИПЕВ',
  'ПРИПЕВ',
  'ПРОИГРЫШ',
  'МОСТ',
  'КОНЦОВКА',
];

export function transposeChord(chord: string, semitones: number, preferFlat: boolean | null): string {
  if (preferFlat === null) return chord;
  const match = chord.match(/^([A-H](?:#|b)?)([^/]*)(?:\/([A-H](?:#|b)?))?$/);
  if (!match || KEY_INDEX[match[1]] === undefined) return chord;
  const noteName = (i: number) => (preferFlat ? FLATS : SHARPS)[(i + semitones + 120) % 12];
  const bass =
    match[3] && KEY_INDEX[match[3]] !== undefined ? '/' + noteName(KEY_INDEX[match[3]]) : '';
  return noteName(KEY_INDEX[match[1]]) + match[2] + bass;
}

export function stripKeyMode(key: string | undefined): string {
  if (!key) return '';
  return key.endsWith('m') ? key.slice(0, -1) : key;
}

export function formatSongKey(key: string | undefined, mode?: SongMode): string {
  const base = stripKeyMode(key);
  if (!base) return '';
  return mode === 'minor' ? `${base}m` : base;
}

export function getKeyShift(fromKey: string | undefined, toKey: string): number {
  const from = stripKeyMode(fromKey);
  const to = stripKeyMode(toKey);
  if (!from || KEY_INDEX[from] === undefined || KEY_INDEX[to] === undefined) return 0;
  return (KEY_INDEX[to] - KEY_INDEX[from] + 12) % 12;
}

export function getStructList(lists: Lists): string[] {
  const raw =
    lists.struct && lists.struct.length ? lists.struct : [...DEFAULT_SECTIONS, 'АККОРДЫ'];
  const base = raw.filter((y) => String(y).trim().toUpperCase() !== 'ФАЙЛ');
  const extra = ['ССЫЛКА'].filter(
    (x) => !base.some((y) => String(y).trim().toUpperCase() === x),
  );
  return [...base, ...extra];
}

export const isChordsSection = (t: string): boolean => String(t).trim().toUpperCase() === 'АККОРДЫ';
export const isLinkSection = (t: string): boolean => String(t).trim().toUpperCase() === 'ССЫЛКА';
export const isFileSection = (t: string): boolean => String(t).trim().toUpperCase() === 'ФАЙЛ';
export const isInstrumentalSection = (t: string): boolean =>
  ['ВСТУПЛЕНИЕ', 'ПРОИГРЫШ', 'ПРОИГРЫШЬ', 'АККОРДЫ'].includes(String(t).trim().toUpperCase());
export const isHiddenInLyricsMode = (t: string): boolean => {
  const u = String(t).trim().toUpperCase();
  return (
    u.startsWith('ВСТУПЛЕНИЕ') ||
    u.startsWith('ПРОИГРЫШ') ||
    u.startsWith('АККОРДЫ')
  );
};

export function normalizeSearch(s: string | undefined): string {
  return String(s || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/[^a-zа-я0-9]+/g, ' ')
    .trim();
}

export interface SongSearchResult extends Song {
  score: number;
  snippet: string;
}

export function searchSongs(songs: Song[], query: string): SongSearchResult[] {
  const sorted = [...songs].sort((a, b) => a.title.localeCompare(b.title, 'ru'));
  const words = normalizeSearch(query).split(' ').filter(Boolean);
  if (!words.length) {
    return sorted.map((s) => ({ ...s, score: 0, snippet: '' }));
  }

  const matched: SongSearchResult[] = [];
  for (const s of sorted) {
    const titleNorm = normalizeSearch(`${s.title} ${s.alt || ''} ${s.en || ''}`);
    const bodyNorm = normalizeSearch((s.sections || []).map((x) => x.x).join('\n'));
    let score = 0;
    let ok = true;

    for (const w of words) {
      const inTitle = titleNorm.includes(w);
      const inBody = bodyNorm.includes(w);
      if (!inTitle && !inBody) {
        ok = false;
        break;
      }
      if (inTitle) {
        score += titleNorm.split(' ').some((x) => x.startsWith(w)) ? 5 : 3;
      }
      if (inBody) score += 1;
    }

    if (!ok) continue;

    const lines = (s.sections || []).flatMap((x) =>
      (x.x || '')
        .split('\n')
        .map((z) => z.replace(/\[[^\]]*\]/g, '').trim()),
    ).filter(Boolean);

    const matchLine =
      lines.find((z) => words.every((w) => normalizeSearch(z).includes(w))) ||
      lines.find((z) => words.some((w) => normalizeSearch(z).includes(w)));
    const snippet =
      matchLine && !words.every((w) => titleNorm.includes(w)) ? matchLine.slice(0, 70) : '';

    matched.push({ ...s, score, snippet });
  }

  return matched.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, 'ru'));
}

export function isServiceEnded(s: Pick<Service, 'date'>): boolean {
  const now = new Date();
  const today =
    now.getFullYear() +
    '-' +
    String(now.getMonth() + 1).padStart(2, '0') +
    '-' +
    String(now.getDate()).padStart(2, '0');
  return Boolean(s.date && s.date < today);
}

export function formatDateRu(date: string | undefined): string {
  return date ? new Date(`${date}T00:00:00`).toLocaleDateString('ru-RU') : '—';
}

export function isServiceNew(me: Member | null, s: Service): boolean {
  if (!me || !s.edited) return false;
  return s.edited.by !== me.id && s.edited.at > ((me.seen || {})[s.id] || 0);
}

export function getUpcomingServices(me: Member | null, services: Service[]): Service[] {
  const pad = (n: number) => String(n).padStart(2, '0');
  const toStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dt = new Date();
  const today = toStr(dt);
  const until = toStr(new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + 14));
  return services
    .filter((z) => isServiceVisible(me, z) && Boolean(z.date) && z.date >= today && z.date <= until)
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        (a.time || '').localeCompare(b.time || '') ||
        (a.created || 0) - (b.created || 0),
    );
}

export type InstrumentalToken =
  | { kind: 'chord'; text: string }
  | { kind: 'bar'; text: string }
  | { kind: 'text'; text: string };

export type LyricSegment =
  | { kind: 'text'; text: string }
  | { kind: 'chord'; chord: string; word: string; mid: boolean };

export interface ParsedLyricLine {
  instrumental: boolean;
  hasMidOnly: boolean;
  instTokens?: InstrumentalToken[];
  segments?: LyricSegment[];
  empty: boolean;
}

export function parseLyricText(
  text: string,
  shift: number,
  preferFlat: boolean | null,
  instrumental: boolean,
): ParsedLyricLine[] {
  return text.split('\n').map((line) => {
    if (instrumental) {
      const tokens: InstrumentalToken[] = [];
      for (const part of line.split(/(\[[^\]]+\])/)) {
        if (!part) continue;
        const m = part.match(/^\[([^\]]+)\]$/);
        if (m) {
          tokens.push({ kind: 'chord', text: transposeChord(m[1].trim(), shift, preferFlat) });
        } else {
          for (const sub of part.split(/([|:]+)/)) {
            if (!sub) continue;
            if (/^[|:]+$/.test(sub)) tokens.push({ kind: 'bar', text: sub });
            else tokens.push({ kind: 'text', text: sub });
          }
        }
      }
      return { instrumental: true, hasMidOnly: false, instTokens: tokens, empty: tokens.length === 0 };
    }

    const parts = line.split(/(\[[^\]]+\])/);
    const segments: LyricSegment[] = [];
    if (parts[0]) segments.push({ kind: 'text', text: parts[0] });
    let hasFixed = false;
    let hasMid = false;
    let prevTail = parts[0] || '';

    for (let i = 1; i < parts.length; i += 2) {
      const chords = [transposeChord(parts[i].slice(1, -1).trim(), shift, preferFlat)];
      let rest = (parts[i + 1] || '').replace(/^[ \t]+/, '');
      while (rest === '' && i + 2 < parts.length) {
        i += 2;
        chords.push(transposeChord(parts[i].slice(1, -1).trim(), shift, preferFlat));
        rest = (parts[i + 1] || '').replace(/^[ \t]+/, '');
      }
      const chordText = chords.join(' ');
      const m = rest.match(/^(\S*)([\s\S]*)$/)!;
      const mid = (prevTail !== '' && !/\s$/.test(prevTail)) || (m[2] === '' && i + 2 < parts.length);
      if (mid) hasMid = true;
      else hasFixed = true;
      segments.push({ kind: 'chord', chord: chordText, word: m[1], mid });
      if (m[2]) segments.push({ kind: 'text', text: m[2] });
      prevTail = m[2] !== '' ? m[2] : m[1];
    }

    return {
      instrumental: false,
      hasMidOnly: hasMid && !hasFixed,
      segments,
      empty: segments.length === 0,
    };
  });
}

export function normalizeLinkUrl(raw: string | undefined): string | null {
  let u = String(raw || '').trim();
  if (!u) return null;
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  if (!/^https?:\/\/[^\s]+$/i.test(u)) return null;
  return u;
}
