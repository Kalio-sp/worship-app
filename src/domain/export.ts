import { apiClient } from '../api/client';
import type { Song } from '../types/models';
import {
  isChordsSection,
  isFileSection,
  isInstrumentalSection,
  isLinkSection,
  transposeChord,
} from './chords';
import { safeFilename, saveFile } from './files';

interface PdfLinePart {
  c?: string;
  t?: string;
}

interface PdfLine {
  h?: string;
  parts?: PdfLinePart[];
  ins?: boolean;
}

function renderSongCanvas(
  song: Song,
  shift: number,
  selectedKey?: string,
  lyricsOnly = false,
): HTMLCanvasElement {
  const sk = selectedKey || '';
  const targetKey = sk || song.key || '';
  const preferFlat = sk ? sk.includes('b') || sk === 'F' : null;
  const W = 1240;
  const H = 1754;
  const M = 70;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!;
  const AC = '#b5471f';
  const FF = '"Segoe UI",Arial,Helvetica,sans-serif';

  g.fillStyle = '#fff';
  g.fillRect(0, 0, W, H);
  g.textBaseline = 'alphabetic';

  g.fillStyle = '#000';
  g.font = `bold 46px ${FF}`;
  g.fillText(song.title, M, M + 46, W - 2 * M);

  g.fillStyle = '#444';
  g.font = `28px ${FF}`;
  const metaLine = lyricsOnly
    ? `BPM: ${song.bpm || '—'}`
    : `Тональность: ${targetKey || '—'}     BPM: ${song.bpm || '—'}`;
  g.fillText(metaLine, M, M + 96);

  g.strokeStyle = '#999';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(M, M + 120);
  g.lineTo(W - M, M + 120);
  g.stroke();

  const top = M + 150;
  const availH = H - M - top;
  const availW = W - 2 * M;
  const lines: PdfLine[] = [];

  const filteredSections = (song.sections || []).filter((z) => {
    if (isLinkSection(z.t) || isFileSection(z.t)) return false;
    if (lyricsOnly) {
      if (isChordsSection(z.t)) return false;
      if (isInstrumentalSection(z.t)) {
        const plain = (z.x || '').replace(/\[[^\]]+\]/g, '').replace(/[|:\s]+/g, '');
        return plain.length > 0;
      }
    }
    return true;
  });

  for (const sec of filteredSections) {
    const ins = !lyricsOnly && isInstrumentalSection(sec.t);
    lines.push({ h: sec.t });
    for (const line of (sec.x || '').split('\n')) {
      const parts: PdfLinePart[] = [];
      if (lyricsOnly) {
        const plain = line.replace(/\[[^\]]+\]/g, '');
        if (plain.trim()) parts.push({ t: plain });
      } else {
        line.split(/(\[[^\]]+\])/).forEach((p, i) => {
          if (i % 2) {
            parts.push({ c: transposeChord(p.slice(1, -1).trim(), shift, preferFlat) });
          } else {
            const text = !ins && i > 0 ? p.replace(/^[ \t]+/, '') : p;
            if (text) parts.push({ t: text });
          }
        });
      }
      lines.push({ parts, ins });
    }
  }

  const measureAndDraw = (fs: number, draw: boolean) => {
    let y = top;
    let maxW = 0;

    for (const l of lines) {
      if (l.h !== undefined) {
        if (y > top) y += fs * 0.5;
        y += fs * 1.1;
        if (draw) {
          g.font = `bold ${fs * 1.05}px ${FF}`;
          g.fillStyle = AC;
          g.fillText(l.h, M, y);
        }
        y += fs * 0.3;
        continue;
      }

      const parts = l.parts || [];
      if (!parts.length) {
        y += fs * 0.7;
        continue;
      }

      const hasChords = !l.ins && parts.some((p) => p.c !== undefined);
      const chordBaseline = y + fs * 0.95;
      const textBaseline = hasChords ? chordBaseline + fs * 1.25 : y + fs * 1.05;
      let x = 0;
      let lastChordRight = -1e9;

      for (const p of parts) {
        if (p.c !== undefined) {
          g.font = `bold ${fs * 0.92}px ${FF}`;
          const w = g.measureText(p.c).width;
          if (l.ins) {
            if (draw) {
              g.fillStyle = AC;
              g.fillText(p.c, M + x, textBaseline);
            }
            x += w;
          } else {
            const cx = Math.max(x, lastChordRight + fs * 0.4);
            if (draw) {
              g.fillStyle = AC;
              g.fillText(p.c, M + cx, chordBaseline);
            }
            lastChordRight = cx + w;
            maxW = Math.max(maxW, lastChordRight);
          }
        } else if (p.t !== undefined) {
          g.font = `${fs}px ${FF}`;
          const w = g.measureText(p.t).width;
          if (draw) {
            g.fillStyle = l.ins && /^[\s|:]+$/.test(p.t) ? AC : '#000';
            g.fillText(p.t, M + x, textBaseline);
          }
          x += w;
        }
      }

      maxW = Math.max(maxW, x);
      y = textBaseline + fs * 0.4;
    }

    return { h: y - top, w: maxW };
  };

  let fs = 34;
  for (; fs >= 9; fs--) {
    const r = measureAndDraw(fs, false);
    if (r.h <= availH && r.w <= availW) break;
  }
  measureAndDraw(fs, true);
  return canvas;
}

async function buildSongPdfBuffer(
  song: Song,
  shift: number,
  selectedKey?: string,
  lyricsOnly = false,
): Promise<ArrayBuffer> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const canvas = renderSongCanvas(song, shift, selectedKey, lyricsOnly);
  doc.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, 210, 297);
  return doc.output('arraybuffer');
}

export async function downloadSongPdf(
  song: Song,
  shift: number,
  selectedKey?: string,
  lyricsOnly = false,
): Promise<void> {
  const buf = await buildSongPdfBuffer(song, shift, selectedKey, lyricsOnly);
  const suffix = lyricsOnly ? ' (только слова)' : '';
  saveFile(`${safeFilename(song.title)}${suffix}.pdf`, buf);
}

export async function downloadAllSongsZip(
  songs: Song[],
  onProgress?: (current: number, total: number) => void,
): Promise<void> {
  if (!songs.length) {
    alert('Песен пока нет');
    return;
  }
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const used: Record<string, number> = {};
  const sorted = [...songs].sort((a, b) => a.title.localeCompare(b.title, 'ru'));

  for (let i = 0; i < sorted.length; i++) {
    onProgress?.(i + 1, sorted.length);
    await new Promise((r) => setTimeout(r, 0));
    const s = sorted[i];
    let name = safeFilename(s.title);
    if (used[name]) {
      used[name]++;
      name += ` (${used[name]})`;
    } else {
      used[name] = 1;
    }
    zip.file(`${name}.pdf`, await buildSongPdfBuffer(s, 0));
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  saveFile('Все песни.zip', blob);
}

export async function downloadUsersExcel(): Promise<void> {
  const [{ rows }, XLSX] = await Promise.all([apiClient.exportUsers(), import('xlsx')]);
  const aoa = [
    ['ID', 'ФИО', 'Город', 'Церковь', 'Логин', 'Пароль'],
    ...rows.map((m) => [m.uid, m.name, m.city, m.church, m.email, m.password]),
  ];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!autofilter'] = { ref: ws['!ref'] || 'A1' };
  ws['!cols'] = [{ wch: 6 }, { wch: 30 }, { wch: 18 }, { wch: 24 }, { wch: 26 }, { wch: 24 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Пользователи');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  saveFile('Пользователи.xlsx', out);
}
