import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { Dropdown } from '../components/Dropdown';
import { LyricBlock, layoutChordsInContainer } from '../components/LyricBlock';
import { useApp } from '../context/AppContext';
import {
  KEYS,
  getKeyShift,
  isChordsSection,
  isFileSection,
  isInstrumentalSection,
  isLinkSection,
  normalizeLinkUrl,
} from '../domain/chords';
import { downloadSongPdf } from '../domain/export';
import { canEditSongs, hasRole, isManager } from '../domain/roles';

export function SongViewPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { me, songs, setOpenFolder, openPickSong } = useApp();

  const song = songs.find((x) => x.id === id);

  const [selectedKey, setSelectedKey] = useState('');
  const [chordsOnly, setChordsOnly] = useState(false);
  const [openAudioIds, setOpenAudioIds] = useState<Record<string, boolean>>({});
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSelectedKey('');
    setChordsOnly(false);
    setOpenAudioIds({});
  }, [id]);

  const shift = selectedKey ? getKeyShift(song?.key, selectedKey) : 0;
  const targetKey = selectedKey || song?.key || '';
  const preferFlat = selectedKey ? selectedKey.includes('b') || selectedKey === 'F' : null;

  useLayoutEffect(() => {
    const run = () => layoutChordsInContainer(containerRef.current);
    run();
    window.addEventListener('resize', run);
    return () => window.removeEventListener('resize', run);
  }, [song, shift, chordsOnly]);

  if (!song) {
    return <Navigate to="/songs" replace />;
  }

  const hasChordsSection = (song.sections || []).some((z) => isChordsSection(z.t));
  const visibleSections = (song.sections || []).filter((z) => !chordsOnly || isChordsSection(z.t));
  const subtitles = [song.alt, song.en].filter(Boolean).join(' · ');

  const authorInfo = song.editedBy
    ? { label: 'Песню отредактировал', name: song.editedBy.name }
    : song.addedBy
      ? { label: 'Песню добавил', name: song.addedBy.name }
      : null;

  const goBackToList = () => {
    if (song.title) setOpenFolder(song.title[0].toUpperCase());
    navigate('/songs', { state: { highlightId: song.id } });
  };

  const handleDownloadPdf = async () => {
    try {
      await downloadSongPdf(song, shift, selectedKey || undefined);
    } catch {
      alert('Не удалось сформировать PDF');
    }
  };

  return (
    <div ref={containerRef}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <button type="button" data-a="bk" onClick={goBackToList}>
          Вернуться к списку
        </button>
        <span className="row">
          {hasRole(me, 'host') && (
            <button
              type="button"
              className="tl tl2"
              data-a="tolist"
              data-v={song.id}
              onClick={() => openPickSong(song.id, targetKey)}
            >
              Добавить в список
            </button>
          )}
          {canEditSongs(me) && (
            <button
              type="button"
              data-a="edit"
              onClick={() => navigate(`/songs/${song.id}/edit`)}
            >
              Изменить
            </button>
          )}
        </span>
      </div>

      <h2 style={{ marginTop: 12, color: 'var(--acc)', fontSize: 27 }}>{song.title}</h2>
      {subtitles && <div className="m">{subtitles}</div>}

      <div className="row" style={{ margin: '12px 0' }}>
        <span className="m" style={{ order: 3, marginLeft: 'auto' }}>
          Тональность
        </span>
        {song.key && (
          <Dropdown
            label={targetKey}
            value={targetKey}
            options={KEYS.map((k) => ({
              value: k,
              label: k,
              isBase: k === song.key,
            }))}
            optionAction="kset"
            onChange={(val) => setSelectedKey(val)}
          />
        )}
        {song.bpm && (
          <span className="cnt" style={{ padding: '2px 10px' }}>
            {song.bpm} bpm
          </span>
        )}
        {hasChordsSection && (
          <button
            type="button"
            className="tl"
            data-a="co"
            style={{ marginLeft: 'auto' }}
            onClick={() => setChordsOnly((v) => !v)}
          >
            {chordsOnly ? 'Показать песню' : 'Только аккорды'}
          </button>
        )}
      </div>

      {visibleSections.map((sec, idx) => {
        if (isLinkSection(sec.t)) {
          const url = normalizeLinkUrl(sec.x);
          if (!url) return null;
          return (
            <div key={idx}>
              <a
                className="lnkb"
                href={url}
                target="_blank"
                rel="noopener noreferrer"
              >
                <i className="ico ico-link" />
                <span>Перейти по ссылке</span>
                <i className="ico ico-arrow-up-right" />
              </a>
            </div>
          );
        }

        if (isFileSection(sec.t)) {
          if (!sec.f || !sec.f.id || !sec.f.url) return null;
          const fileId = sec.f.id;
          const open = Boolean(openAudioIds[fileId]);
          return (
            <div key={idx}>
              <button
                type="button"
                className="lnkb"
                data-a="aud"
                data-v={fileId}
                onClick={() =>
                  setOpenAudioIds((prev) => ({ ...prev, [fileId]: !prev[fileId] }))
                }
              >
                <i className="ico ico-headphones" />
                <span>Слушать песню</span>
              </button>
              {open && (
                <div id={`au_${fileId}`}>
                  <audio
                    controls
                    autoPlay
                    style={{ width: '100%', marginTop: 8 }}
                    src={sec.f.url}
                  />
                </div>
              )}
            </div>
          );
        }

        return (
          <div key={idx} className="box">
            <div className="st">{sec.t}</div>
            <LyricBlock
              text={sec.x || ''}
              shift={shift}
              preferFlat={preferFlat}
              instrumental={isInstrumentalSection(sec.t)}
            />
          </div>
        );
      })}

      <div className="row" style={{ marginTop: 24, justifyContent: 'space-between' }}>
        <button type="button" data-a="dlsong" onClick={() => void handleDownloadPdf()}>
          Скачать песню
        </button>
        {isManager(me) && authorInfo && (
          <div className="m" style={{ marginLeft: 'auto', textAlign: 'right' }}>
            {authorInfo.label} «{authorInfo.name || ''}»
          </div>
        )}
      </div>
    </div>
  );
}
