import React, { useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Dropdown } from '../components/Dropdown';
import { type DraftServiceSong, useApp } from '../context/AppContext';
import { useToast } from '../context/ToastContext';
import {
  KEYS,
  formatDateRu,
  formatSongKey,
  isServiceEnded,
  stripKeyMode,
} from '../domain/chords';
import { randomId } from '../domain/files';
import { canManageServices, isServiceVisible, ownsService } from '../domain/roles';

export function ServiceSongsPage() {
  const { serviceId } = useParams<{ serviceId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const {
    me,
    members,
    services,
    songs,
    writeDoc,
    setOpenFolder,
    setSearchQuery,
    serviceListDraft,
    setServiceListDraft,
  } = useApp();
  const { showToast } = useToast();

  const [dragUid, setDragUid] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  const service = services.find((s) => s.id === serviceId);
  if (!service || !isServiceVisible(me, service)) {
    return <Navigate to="/" replace />;
  }

  const lastSongId = (location.state as { highlightId?: string } | null)?.highlightId;

  const serviceSongs = (service.songs || [])
    .map((item) => {
      const fullSong = songs.find((x) => x.id === item.id);
      return fullSong ? { item, fullSong } : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const canEditList = Boolean(
    canManageServices(me) &&
      ownsService(me, service, members) &&
      (!isServiceEnded(service) || me?.role === 'admin'),
  );

  const isEditing = Boolean(
    canEditList && serviceListDraft && serviceListDraft.serviceId === service.id,
  );
  const draftSongs: DraftServiceSong[] = isEditing ? serviceListDraft!.songs : [];

  const startEditing = () => {
    setErr('');
    setServiceListDraft({
      serviceId: service.id,
      replaceIdx: null,
      songs: serviceSongs.map(({ item, fullSong }) => ({
        _uid: randomId(),
        id: item.id,
        title: fullSong.title || item.title,
        key: stripKeyMode(item.key || fullSong.key),
      })),
    });
  };

  const cancelEditing = () => {
    setErr('');
    setDragUid(null);
    setServiceListDraft(null);
  };

  const updateDraftSongs = (updater: (prev: DraftServiceSong[]) => DraftServiceSong[]) => {
    setServiceListDraft((prev) => {
      if (!prev || prev.serviceId !== service.id) return prev;
      return { ...prev, songs: updater(prev.songs) };
    });
  };

  const handleGripPointerDown = (e: React.PointerEvent<HTMLButtonElement>, uid: string) => {
    e.preventDefault();
    setDragUid(uid);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleGripPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragUid || !listRef.current) return;
    const y = e.clientY;
    const rows = Array.from(listRef.current.querySelectorAll<HTMLElement>('.svc-ed-row'));
    const fromIdx = draftSongs.findIndex((s) => s._uid === dragUid);
    if (fromIdx < 0) return;

    for (let i = 0; i < rows.length; i++) {
      if (i === fromIdx) continue;
      const rect = rows[i].getBoundingClientRect();
      if (y >= rect.top && y <= rect.bottom) {
        const insertBefore = y < rect.top + rect.height / 2;
        const targetIdx = insertBefore ? i : i + 1;
        const adjusted = targetIdx > fromIdx ? targetIdx - 1 : targetIdx;
        if (adjusted !== fromIdx) {
          updateDraftSongs((prev) => {
            const next = [...prev];
            const [moved] = next.splice(fromIdx, 1);
            next.splice(adjusted, 0, moved);
            return next;
          });
        }
        break;
      }
    }

    if (y < 70) window.scrollBy(0, -14);
    else if (y > window.innerHeight - 70) window.scrollBy(0, 14);
  };

  const endDrag = () => setDragUid(null);

  const handleReplaceClick = (idx: number) => {
    setServiceListDraft({
      serviceId: service.id,
      songs: draftSongs,
      replaceIdx: idx,
    });
    setOpenFolder(null);
    setSearchQuery('');
    navigate('/songs');
  };

  const handleSave = async () => {
    if (!me) return;
    setSaving(true);
    setErr('');
    try {
      await writeDoc('update', 'services', service.id, {
        songs: draftSongs.map((s) => ({
          id: s.id,
          title: s.title,
          key: stripKeyMode(s.key),
        })),
        edited: { at: Date.now(), by: me.id },
      });
      setServiceListDraft(null);
      showToast('Изменения сохранены');
    } catch {
      setErr('Не удалось сохранить изменения');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <h2 className="pg">
        {service.title}{' '}
        <span className="cnt">{isEditing ? draftSongs.length : serviceSongs.length}</span>
      </h2>
      <div className="m" style={{ marginTop: 4, marginBottom: 14 }}>
        {formatDateRu(service.date)}
        {service.time ? ` · ${service.time}` : ''}
        {service.host ? ` · ${service.host.name}` : ''}
      </div>

      {isEditing ? (
        <>
          <div id="res" ref={listRef}>
            {!draftSongs.length ? (
              <p className="m">В списке не осталось песен.</p>
            ) : (
              <div className="fl svc-ed-list">
                {draftSongs.map((item, idx) => {
                  const fullSong = songs.find((x) => x.id === item.id);
                  const mode = fullSong?.mode;
                  const baseKey = stripKeyMode(item.key || fullSong?.key);
                  const isDragging = dragUid === item._uid;
                  return (
                    <div
                      key={item._uid}
                      className={`svc-ed-row${isDragging ? ' dragging' : ''}`}
                    >
                      <div className="svc-ed-main">
                        <button
                          type="button"
                          className="grip"
                          title="Перетащите, чтобы поменять местами"
                          aria-label="Перетащить"
                          onPointerDown={(e) => handleGripPointerDown(e, item._uid)}
                          onPointerMove={handleGripPointerMove}
                          onPointerUp={endDrag}
                          onPointerCancel={endDrag}
                        >
                          <i className="ico ico-grip" />
                        </button>
                        <span className="svc-ed-title">
                          {idx + 1}. {fullSong?.title || item.title}
                        </span>
                      </div>

                      <div className="svc-ed-actions">
                        <Dropdown
                          className="svc-key-dd"
                          label={baseKey ? formatSongKey(baseKey, mode) : '—'}
                          value={baseKey}
                          options={[
                            ...(baseKey ? [] : [{ value: '', label: '—' }]),
                            ...KEYS.map((k) => ({
                              value: k,
                              label: formatSongKey(k, mode),
                              isBase: Boolean(fullSong?.key && k === fullSong.key),
                            })),
                          ]}
                          onChange={(val) =>
                            updateDraftSongs((prev) =>
                              prev.map((s) => (s._uid === item._uid ? { ...s, key: val } : s)),
                            )
                          }
                        />
                        <button
                          type="button"
                          className="svc-ed-replace"
                          data-a="svc_replace"
                          aria-label="Заменить"
                          title="Заменить"
                          onClick={() => handleReplaceClick(idx)}
                        >
                          <i className="ico ico-replace" />
                          <span className="svc-ed-lbl">Заменить</span>
                        </button>
                        <button
                          type="button"
                          className="d svc-ed-del"
                          data-a="svc_delitem"
                          aria-label="Удалить"
                          title="Удалить"
                          onClick={() =>
                            updateDraftSongs((prev) => prev.filter((s) => s._uid !== item._uid))
                          }
                        >
                          <i className="ico ico-x" />
                          <span className="svc-ed-lbl">Удалить</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {err && (
            <div className="err" style={{ textAlign: 'center', marginTop: 10 }}>
              {err}
            </div>
          )}

          <div className="row" style={{ justifyContent: 'center', marginTop: 18 }}>
            <button type="button" data-a="svc_ed_cancel" disabled={saving} onClick={cancelEditing}>
              Отменить
            </button>
            <button
              type="button"
              className="p"
              data-a="svc_ed_save"
              disabled={saving}
              onClick={() => void handleSave()}
            >
              Сохранить изменения
            </button>
          </div>
        </>
      ) : (
        <>
          <div id="res">
            {!serviceSongs.length ? (
              <p className="m">В этом служении песен пока нет.</p>
            ) : (
              <div className="fl">
                {serviceSongs.map(({ item, fullSong }, idx) => {
                  const baseKey = stripKeyMode(item.key || fullSong.key);
                  const displayKey = formatSongKey(baseKey, fullSong.mode);
                  const displayBpm = fullSong.bpm || '';
                  return (
                    <div
                      key={`${item.id}-${idx}`}
                      className={`l${item.id === lastSongId ? ' hl' : ''}`}
                      data-a="open"
                      data-v={item.id}
                      onClick={() =>
                        navigate(`/songs/${item.id}`, {
                          state: {
                            ...(baseKey ? { initialKey: baseKey } : {}),
                            fromServiceListId: service.id,
                            fromServiceSongIdx: idx,
                          },
                        })
                      }
                    >
                      <span>
                        {idx + 1}. {fullSong.title || item.title}
                      </span>
                      <small className="song-meta">
                        {displayKey}
                        {displayBpm ? ` · ${displayBpm}` : ''}
                      </small>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {canEditList && (
            <div className="row" style={{ justifyContent: 'center', marginTop: 18 }}>
              <button type="button" className="p" data-a="svc_ed_start" onClick={startEditing}>
                Редактировать список
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
