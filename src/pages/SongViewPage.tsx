import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Dropdown } from '../components/Dropdown';
import { LyricBlock, layoutChordsInContainer } from '../components/LyricBlock';
import { Modal } from '../components/Modal';
import { useApp } from '../context/AppContext';
import { useToast } from '../context/ToastContext';
import {
  KEYS,
  formatSongKey,
  getKeyShift,
  isChordsSection,
  isFileSection,
  isHiddenInLyricsMode,
  isInstrumentalSection,
  isLinkSection,
  normalizeLinkUrl,
  stripKeyMode,
} from '../domain/chords';
import { downloadSongPdf } from '../domain/export';
import { canEditSongs, canManageServices, isManager } from '../domain/roles';

type SongViewMode = 'all' | 'chords' | 'lyrics';

const VIEW_MODE_OPTIONS: Array<{ value: SongViewMode; label: string }> = [
  { value: 'all', label: 'Слова с аккордами' },
  { value: 'chords', label: 'Только аккорды' },
  { value: 'lyrics', label: 'Только слова' },
];

export function SongViewPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const {
    me,
    songs,
    services,
    setOpenFolder,
    openPickSong,
    serviceListDraft,
    setServiceListDraft,
  } = useApp();
  const { showToast } = useToast();

  const song = songs.find((x) => x.id === id);
  const navState = location.state as {
    initialKey?: string;
    fromHomeServiceId?: string;
    fromServiceListId?: string;
    fromServiceSongIdx?: number;
    initialViewMode?: SongViewMode;
  } | null;
  const initialKey = stripKeyMode(navState?.initialKey);
  const fromHomeServiceId = navState?.fromHomeServiceId || '';
  const fromServiceListId = navState?.fromServiceListId || '';
  const fromServiceSongIdx = navState?.fromServiceSongIdx;
  const initialViewMode: SongViewMode =
    navState?.initialViewMode === 'chords' || navState?.initialViewMode === 'lyrics'
      ? navState.initialViewMode
      : 'all';

  const [selectedKey, setSelectedKey] = useState(() =>
    initialKey && song?.key && initialKey !== song.key ? initialKey : '',
  );
  const [viewMode, setViewMode] = useState<SongViewMode>(() => initialViewMode);
  const [openAudioIds, setOpenAudioIds] = useState<Record<string, boolean>>({});
  const [stuck, setStuck] = useState(false);
  const [dlModalOpen, setDlModalOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const stickySentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSelectedKey(initialKey && song?.key && initialKey !== song.key ? initialKey : '');
    setViewMode(initialViewMode);
    setOpenAudioIds({});
  }, [id, initialKey, initialViewMode, song?.key]);

  useEffect(() => {
    const sentinel = stickySentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      ([entry]) => setStuck(!entry.isIntersecting),
      { threshold: 0 },
    );
    obs.observe(sentinel);
    return () => obs.disconnect();
  }, [id]);

  const shift = selectedKey ? getKeyShift(song?.key, selectedKey) : 0;
  const targetKey = selectedKey || song?.key || '';
  const preferFlat = selectedKey ? selectedKey.includes('b') || selectedKey === 'F' : null;

  useLayoutEffect(() => {
    const run = () => layoutChordsInContainer(containerRef.current);
    run();
    window.addEventListener('resize', run);
    return () => window.removeEventListener('resize', run);
  }, [song, shift, viewMode]);

  if (!song) {
    return <Navigate to="/songs" replace />;
  }

  const visibleSections = (song.sections || []).filter((sec) => {
    if (viewMode === 'chords') return isChordsSection(sec.t);
    if (viewMode === 'lyrics') return !isHiddenInLyricsMode(sec.t);
    return true;
  });

  const currentModeLabel =
    VIEW_MODE_OPTIONS.find((o) => o.value === viewMode)?.label || 'Слова с аккордами';
  const subtitles = [song.alt, song.en].filter(Boolean).join(' · ');

  const authorInfo = song.editedBy
    ? { label: 'Песню отредактировал', name: song.editedBy.name }
    : song.addedBy
      ? { label: 'Песню добавил', name: song.addedBy.name }
      : null;

  const listService = fromServiceListId
    ? services.find((s) => s.id === fromServiceListId) || null
    : null;
  const listServiceSongs = listService
    ? (listService.songs || []).filter((z) => songs.some((x) => x.id === z.id))
    : [];
  const listIdx =
    fromServiceListId && listServiceSongs.length
      ? typeof fromServiceSongIdx === 'number' &&
        listServiceSongs[fromServiceSongIdx]?.id === song.id
        ? fromServiceSongIdx
        : listServiceSongs.findIndex((z) => z.id === song.id)
      : -1;
  const prevServiceSong = listIdx > 0 ? listServiceSongs[listIdx - 1] : null;
  const nextServiceSong =
    listIdx >= 0 && listIdx < listServiceSongs.length - 1
      ? listServiceSongs[listIdx + 1]
      : null;

  const goBack = () => {
    if (fromServiceListId) {
      navigate(`/services/${fromServiceListId}/songs`, {
        state: { highlightId: song.id },
      });
      return;
    }
    if (fromHomeServiceId) {
      navigate('/', { state: { openServiceId: fromHomeServiceId } });
      return;
    }
    if (song.title) setOpenFolder(song.title[0].toUpperCase());
    navigate('/songs', { state: { highlightId: song.id } });
  };

  const goServiceSong = (target: { id: string; key?: string }, idx: number) => {
    navigate(`/songs/${target.id}`, {
      state: {
        ...(target.key ? { initialKey: target.key } : {}),
        fromServiceListId,
        fromServiceSongIdx: idx,
        initialViewMode: viewMode,
      },
    });
    window.scrollTo(0, 0);
  };

  const handleDownloadPdf = async (lyricsOnly: boolean) => {
    setDlModalOpen(false);
    try {
      await downloadSongPdf(
        song,
        lyricsOnly ? 0 : shift,
        lyricsOnly ? undefined : selectedKey || undefined,
        lyricsOnly,
      );
    } catch {
      alert('Не удалось сформировать PDF');
    }
  };

  const isReplaceMode = Boolean(serviceListDraft && serviceListDraft.replaceIdx !== null);

  const handleConfirmReplace = () => {
    if (!serviceListDraft || serviceListDraft.replaceIdx === null) return;
    const idx = serviceListDraft.replaceIdx;
    const targetServiceId = serviceListDraft.serviceId;
    const nextKey = stripKeyMode(targetKey || song.key);
    setServiceListDraft((prev) => {
      if (!prev || prev.serviceId !== targetServiceId || prev.replaceIdx === null) return prev;
      const nextSongs = prev.songs.map((item, i) =>
        i === idx ? { ...item, id: song.id, title: song.title, key: nextKey } : item,
      );
      return { ...prev, songs: nextSongs, replaceIdx: null };
    });
    showToast('Песня заменена в списке');
    navigate(`/services/${targetServiceId}/songs`);
  };

  return (
    <div ref={containerRef}>
      {fromServiceListId ? (
        <>
          <div className="song-list-nav">
            <button type="button" data-a="bk" onClick={goBack}>
              <i className="ico ico-arrow-left" /> Перейти к списку
            </button>
            {(prevServiceSong || nextServiceSong) && (
              <span className={`song-step-nav${prevServiceSong && nextServiceSong ? ' both' : ''}`}>
                {prevServiceSong && (
                  <button
                    type="button"
                    data-a="prevsong"
                    aria-label="Предыдущая песня"
                    title="Предыдущая песня"
                    onClick={() => goServiceSong(prevServiceSong, listIdx - 1)}
                  >
                    <i className="ico ico-chevrons-left" />
                    <span className="step-lbl">Предыдущая песня</span>
                  </button>
                )}
                {nextServiceSong && (
                  <button
                    type="button"
                    data-a="nextsong"
                    aria-label="Следующая песня"
                    title="Следующая песня"
                    onClick={() => goServiceSong(nextServiceSong, listIdx + 1)}
                  >
                    <span className="step-lbl">Следующая песня</span>
                    <i className="ico ico-chevrons-right" />
                  </button>
                )}
              </span>
            )}
          </div>
          {(canManageServices(me) || canEditSongs(me)) && (
            <div className="row" style={{ marginTop: 8, justifyContent: 'flex-end' }}>
              {canManageServices(me) && (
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
            </div>
          )}
        </>
      ) : (
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <button type="button" data-a="bk" onClick={goBack}>
            <i className="ico ico-arrow-left" />{' '}
            {fromHomeServiceId ? 'Вернуться на Главную' : 'Вернуться к списку'}
          </button>
          <span className="row">
            {isReplaceMode ? (
              <button
                type="button"
                className="p"
                data-a="confirm_replace"
                onClick={handleConfirmReplace}
              >
                Добавить в список
              </button>
            ) : (
              <>
                {canManageServices(me) && (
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
              </>
            )}
          </span>
        </div>
      )}

      <h2 style={{ marginTop: 12, color: 'var(--acc)', fontSize: 27 }}>{song.title}</h2>
      {subtitles && <div className="m">{subtitles}</div>}

      <div ref={stickySentinelRef} className="sticky-sentinel" aria-hidden="true" />
      <div className={`row song-controls${stuck ? ' stuck' : ''}`}>
        {song.key && viewMode !== 'lyrics' && <span className="m key-label">Тональность</span>}
        {song.key && viewMode !== 'lyrics' && (
          <Dropdown
            label={formatSongKey(targetKey, song.mode)}
            value={targetKey}
            options={KEYS.map((k) => ({
              value: k,
              label: formatSongKey(k, song.mode),
              isBase: k === song.key,
            }))}
            optionAction="kset"
            onChange={(val) => setSelectedKey(val)}
          />
        )}
        {song.bpm && (
          <span className="cnt">
            {song.bpm} bpm
          </span>
        )}
        <Dropdown
          className="vm-dd"
          label={currentModeLabel}
          value={viewMode}
          options={VIEW_MODE_OPTIONS}
          optionAction="vmode"
          onChange={(val) => setViewMode(val as SongViewMode)}
        />
      </div>

      {viewMode === 'chords' && !visibleSections.length && (
        <p className="m">Раздел «АККОРДЫ» в этой песне не добавлен.</p>
      )}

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
              hideChords={viewMode === 'lyrics'}
            />
          </div>
        );
      })}

      <div className="row" style={{ marginTop: 24, justifyContent: 'space-between' }}>
        <button type="button" data-a="dlsong" onClick={() => setDlModalOpen(true)}>
          Скачать песню
        </button>
        {isManager(me) && authorInfo && (
          <div className="m" style={{ marginLeft: 'auto', textAlign: 'right' }}>
            {authorInfo.label} «{authorInfo.name || ''}»
          </div>
        )}
      </div>

      {dlModalOpen && (
        <Modal onClose={() => setDlModalOpen(false)} align="center">
          <h2 style={{ fontSize: 18, marginBottom: 14 }}>Скачать песню</h2>
          <div className="row">
            <button
              type="button"
              className="p"
              data-x="dl_all"
              onClick={() => void handleDownloadPdf(false)}
            >
              Слова с аккордами
            </button>
            <button
              type="button"
              data-x="dl_lyrics"
              onClick={() => void handleDownloadPdf(true)}
            >
              Только слова
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
