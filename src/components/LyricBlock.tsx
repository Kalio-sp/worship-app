import { useMemo } from 'react';
import { type LyricSegment, parseLyricText } from '../domain/chords';

interface LyricBlockProps {
  text: string;
  shift: number;
  preferFlat: boolean | null;
  instrumental: boolean;
  hideChords?: boolean;
}

type RenderItem =
  | { kind: 'text'; text: string }
  | { kind: 'chord'; chord: string; word: string }
  | { kind: 'midGroup'; prefix: string; chords: Array<{ chord: string; word: string }> };

function groupLineSegments(segments: LyricSegment[]): RenderItem[] {
  const items: RenderItem[] = [];
  for (const seg of segments) {
    if (seg.kind === 'chord' && seg.mid) {
      const prev = items[items.length - 1];
      if (prev && prev.kind === 'midGroup') {
        prev.chords.push({ chord: seg.chord, word: seg.word });
      } else if (prev && prev.kind === 'text') {
        const m = prev.text.match(/^([\s\S]*?)(\S+)$/);
        if (m) {
          if (m[1]) prev.text = m[1];
          else items.pop();
          items.push({
            kind: 'midGroup',
            prefix: m[2],
            chords: [{ chord: seg.chord, word: seg.word }],
          });
        } else {
          items.push({
            kind: 'midGroup',
            prefix: '',
            chords: [{ chord: seg.chord, word: seg.word }],
          });
        }
      } else {
        items.push({
          kind: 'midGroup',
          prefix: '',
          chords: [{ chord: seg.chord, word: seg.word }],
        });
      }
    } else if (seg.kind === 'chord') {
      items.push({ kind: 'chord', chord: seg.chord, word: seg.word });
    } else {
      items.push({ kind: 'text', text: seg.text });
    }
  }
  return items;
}

export function LyricBlock({
  text,
  shift,
  preferFlat,
  instrumental,
  hideChords = false,
}: LyricBlockProps) {
  const plainLines = useMemo(() => {
    if (!hideChords) return null;
    return text.split('\n').map((line) => line.replace(/\[[^\]]+\]/g, ''));
  }, [text, hideChords]);

  const lines = useMemo(
    () => (hideChords ? [] : parseLyricText(text, shift, preferFlat, instrumental)),
    [text, shift, preferFlat, instrumental, hideChords],
  );

  if (hideChords && plainLines) {
    return (
      <>
        {plainLines.map((line, idx) => (
          <div key={idx} className="ln">
            {line.trim() ? line : '\u00A0'}
          </div>
        ))}
      </>
    );
  }

  return (
    <>
      {lines.map((line, lineIdx) => {
        if (line.empty) {
          return (
            <div key={lineIdx} className="ln">
              &nbsp;
            </div>
          );
        }

        if (line.instrumental && line.instTokens) {
          return (
            <div key={lineIdx} className="ln">
              {line.instTokens.map((tok, i) =>
                tok.kind === 'text' ? (
                  <span key={i}>{tok.text}</span>
                ) : (
                  <span key={i} className="ic">
                    {tok.text}
                  </span>
                ),
              )}
            </div>
          );
        }

        const items = groupLineSegments(line.segments || []);

        return (
          <div key={lineIdx} className="ln">
            {items.map((item, i) => {
              if (item.kind === 'text') return <span key={i}>{item.text}</span>;
              if (item.kind === 'midGroup') {
                return (
                  <span key={i} className="nw">
                    {item.prefix}
                    {item.chords.map((c, j) => (
                      <span key={j} className="sg sm">
                        <span className="c">{c.chord}</span>
                        {c.word || '\u200B'}
                      </span>
                    ))}
                  </span>
                );
              }
              return (
                <span key={i} className="sg">
                  <span className="c">{item.chord}</span>
                  <span className="h">{item.word || '\u00A0'}</span>
                </span>
              );
            })}
          </div>
        );
      })}
    </>
  );
}

/** Раздвигает аккорды в строке, чтобы они не налезали друг на друга */
export function layoutChordsInContainer(container: HTMLElement | null): void {
  if (!container) return;
  container.querySelectorAll<HTMLElement>('.ln').forEach((lineEl) => {
    const chords = Array.from(lineEl.querySelectorAll<HTMLElement>('.c'));
    chords.forEach((c) => {
      c.style.transform = '';
    });
    let edge = -1e9;
    let top: number | null = null;
    chords.forEach((c) => {
      const r = c.getBoundingClientRect();
      if (top === null || Math.abs(r.top - top) > 6) {
        top = r.top;
        edge = -1e9;
      }
      const dx = r.left < edge + 8 ? edge + 8 - r.left : 0;
      if (dx) c.style.transform = `translateX(${dx}px)`;
      edge = r.right + dx;
    });
  });
}
