import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { formatSongKey, normalizeSearch, searchSongs } from '../domain/chords';
import { downloadAllSongsZip } from '../domain/export';
import { canEditSongs, isManager } from '../domain/roles';

export function SongsPage() {
  const {
    me,
    songs,
    searchQuery,
    setSearchQuery,
    openFolder,
    setOpenFolder,
    serviceListDraft,
    setServiceListDraft,
  } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const lastSongId = (location.state as { highlightId?: string } | null)?.highlightId;

  const [zipProgress, setZipProgress] = useState<string | null>(null);
  const [searchFocused, setSearchFocused] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const scrollTimerRef = useRef<number | null>(null);
  const blurTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current);
      if (blurTimerRef.current !== null) window.clearTimeout(blurTimerRef.current);
    };
  }, []);

  const scrollSearchToTop = (el: HTMLInputElement) => {
    if (!window.matchMedia('(max-width: 640px)').matches) return;
    if (blurTimerRef.current !== null) {
      window.clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
    setSearchFocused(true);
    const wrap = el.closest('.search-wrap') || el;
    const doScroll = () => {
      const sat =
        parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sat')) || 0;
      const rect = wrap.getBoundingClientRect();
      if (Math.abs(rect.top - sat) <= 6) return;
      const top = Math.max(0, window.scrollY + rect.top - sat);
      window.scrollTo({ top, behavior: 'smooth' });
    };
    window.requestAnimationFrame(doScroll);
    if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = window.setTimeout(doScroll, 300);
  };

  const handleSearchBlur = () => {
    if (blurTimerRef.current !== null) window.clearTimeout(blurTimerRef.current);
    blurTimerRef.current = window.setTimeout(() => setSearchFocused(false), 300);
  };

  const hasSearch = normalizeSearch(searchQuery).length > 0;
  const results = useMemo(() => searchSongs(songs, searchQuery), [songs, searchQuery]);

  const groups = useMemo(() => {
    if (hasSearch) return [];
    const map = new Map<string, typeof results>();
    for (const s of results) {
      const letter = (s.title[0] || '#').toUpperCase();
      const bucket = map.get(letter) || [];
      bucket.push(s);
      map.set(letter, bucket);
    }
    return Array.from(map.entries());
  }, [results, hasSearch]);

  const handleDownloadAll = async () => {
    if (!songs.length) {
      alert('Песен пока нет');
      return;
    }
    setZipProgress(`Формирование 1 из ${songs.length}`);
    try {
      await downloadAllSongsZip(songs, (cur, total) => {
        setZipProgress(`Формирование ${cur} из ${total}`);
      });
    } catch {
      alert('Не удалось сформировать архив');
    } finally {
      setZipProgress(null);
    }
  };

  const renderSongRow = (s: (typeof results)[number], idx: number) => (
    <div
      key={s.id}
      className={`l${s.id === lastSongId ? ' hl' : ''}`}
      data-a="open"
      data-v={s.id}
      onClick={() => navigate(`/songs/${s.id}`)}
    >
      <span>
        {idx + 1}. {s.title}
        {s.snippet && (
          <>
            <br />
            <small>{s.snippet}</small>
          </>
        )}
      </span>
      <small className="song-meta">
        {formatSongKey(s.key, s.mode)}
        {s.bpm ? ` · ${s.bpm}` : ''}
      </small>
    </div>
  );

  const isReplaceMode = Boolean(serviceListDraft && serviceListDraft.replaceIdx !== null);
  const replacingSong =
    isReplaceMode && serviceListDraft
      ? serviceListDraft.songs[serviceListDraft.replaceIdx!] || null
      : null;

  return (
    <div>
      {isReplaceMode && serviceListDraft && (
        <div className="replace-banner">
          <span style={{ fontSize: 14 }}>
            Выберите песню на замену{replacingSong ? `: «${replacingSong.title}»` : ''}
          </span>
          <button
            type="button"
            onClick={() => {
              const targetSvcId = serviceListDraft.serviceId;
              setServiceListDraft((prev) => (prev ? { ...prev, replaceIdx: null } : null));
              navigate(`/services/${targetSvcId}/songs`);
            }}
          >
            Отмена
          </button>
        </div>
      )}

      <div className="row" style={{ justifyContent: 'space-between', marginTop: isReplaceMode ? 12 : 0 }}>
        <h2 className="pg">
          Список песен{' '}
          <span className="cnt" id="cnt">
            {songs.length}
          </span>
        </h2>
        <span className="row">
          {canEditSongs(me) && (
            <button
              type="button"
              className="p"
              data-a="new"
              onClick={() => navigate('/songs/new')}
            >
              + Песня
            </button>
          )}
          {isManager(me) && (
            <button
              type="button"
              data-a="dlall"
              disabled={zipProgress !== null}
              onClick={() => void handleDownloadAll()}
            >
              {zipProgress ?? 'Скачать все песни'}
            </button>
          )}
        </span>
      </div>

      <div className="search-wrap">
        <div className="search-box">
          <input
            ref={searchInputRef}
            id="q"
            type="search"
            placeholder="Поиск по названию и тексту"
            autoComplete="off"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onFocus={(e) => scrollSearchToTop(e.currentTarget)}
            onBlur={handleSearchBlur}
          />
          {searchQuery.length > 0 && (
            <button
              type="button"
              className="search-clear"
              aria-label="Очистить поиск"
              title="Очистить поиск"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setSearchQuery('');
                searchInputRef.current?.focus();
              }}
            >
              <i className="ico ico-x" />
            </button>
          )}
        </div>
      </div>

      <div id="res" className={searchFocused || hasSearch ? 'search-active' : undefined}>
        {!songs.length ? (
          <p className="m">Песен пока нет.</p>
        ) : hasSearch ? (
          results.length ? (
            results.map((s, idx) => renderSongRow(s, idx))
          ) : (
            <p className="m">Ничего не найдено.</p>
          )
        ) : (
          groups.map(([letter, items]) => {
            const isOpen = openFolder === letter;
            const toggle = () => setOpenFolder(isOpen ? null : letter);
            return (
              <React.Fragment key={letter}>
                <div className="fd">
                  <button
                    type="button"
                    className="fb"
                    data-a="fold"
                    data-v={letter}
                    onClick={toggle}
                  >
                    <span className="fb-l">{letter}</span> - {items.length}
                  </button>
                  <button
                    type="button"
                    className={isOpen ? 'foldon' : ''}
                    data-a="fold"
                    data-v={letter}
                    onClick={toggle}
                  >
                    {isOpen ? 'Свернуть список' : 'Раскрыть список'}
                  </button>
                </div>
                {isOpen && (
                  <div className="fl">
                    {items.map((s, idx) => renderSongRow(s, idx))}
                  </div>
                )}
              </React.Fragment>
            );
          })
        )}
      </div>
    </div>
  );
}
