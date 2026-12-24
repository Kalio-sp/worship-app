import React, { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { normalizeSearch, searchSongs } from '../domain/chords';
import { downloadAllSongsZip } from '../domain/export';
import { canEditSongs, hasRole, isManager } from '../domain/roles';

export function SongsPage() {
  const {
    me,
    songs,
    searchQuery,
    setSearchQuery,
    openFolder,
    setOpenFolder,
    openPickSong,
  } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const lastSongId = (location.state as { highlightId?: string } | null)?.highlightId;

  const [zipProgress, setZipProgress] = useState<string | null>(null);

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
      {hasRole(me, 'host') && (
        <button
          type="button"
          className="tl tl2"
          data-a="tolist"
          data-v={s.id}
          style={{ marginLeft: 'auto' }}
          onClick={(e) => {
            e.stopPropagation();
            openPickSong(s.id, s.key || '');
          }}
        >
          Добавить в список
        </button>
      )}
      <small>
        {s.key || ''}
        {s.bpm ? ` · ${s.bpm}` : ''}
      </small>
    </div>
  );

  return (
    <div>
      <div className="row" style={{ justifyContent: 'space-between' }}>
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

      <input
        id="q"
        type="search"
        style={{ marginTop: 20 }}
        placeholder="Поиск по названию и тексту"
        autoComplete="off"
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
      />

      <div id="res">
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
                    {letter} - {items.length}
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
