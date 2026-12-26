import { useMemo } from 'react';
import { parseLyricText } from '../domain/chords';

interface LyricBlockProps {
  text: string;
  shift: number;
  preferFlat: boolean | null;
  instrumental: boolean;
  hideChords?: boolean;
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

        return (
          <div key={lineIdx} className={`ln${line.hasMidOnly ? ' hc' : ''}`}>
            {(line.segments || []).map((seg, i) => {
              if (seg.kind === 'text') return <span key={i}>{seg.text}</span>;
              if (seg.mid) {
                return (
                  <span key={i} className="sg sm">
                    <span className="c">{seg.chord}</span>
                    {seg.word}
                  </span>
                );
              }
              return (
                <span key={i} className="sg">
                  <span className="c">{seg.chord}</span>
                  <span className="h">{seg.word || '\u00A0'}</span>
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
