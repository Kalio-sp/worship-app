import React, { useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useApp } from '../context/AppContext';
import {
  KEYS,
  getStructList,
  isFileSection,
  isInstrumentalSection,
  isLinkSection,
} from '../domain/chords';
import { randomId } from '../domain/files';
import { canEditSongs } from '../domain/roles';
import type { SongMode, SongSection } from '../types/models';

interface DraftSection extends SongSection {
  _key: string;
}

export function SongEditPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { me, songs, lists, writeDoc, uploadMp3 } = useApp();

  const existing = id ? songs.find((s) => s.id === id) : undefined;
  const structOptions = useMemo(() => getStructList(lists), [lists]);

  const [title, setTitle] = useState(() => existing?.title || '');
  const [alt, setAlt] = useState(() => existing?.alt || '');
  const [en, setEn] = useState(() => existing?.en || '');
  const [songKey, setSongKey] = useState(() => existing?.key || '');
  const [songMode, setSongMode] = useState<SongMode>(() =>
    existing?.mode === 'minor' ? 'minor' : 'major',
  );
  const [bpm, setBpm] = useState(() => existing?.bpm || '');
  const [sections, setSections] = useState<DraftSection[]>(() =>
    existing?.sections?.length
      ? existing.sections.map((s) => ({
          t: s.t,
          x: s.x || '',
          f: s.f ? { ...s.f } : null,
          _key: randomId(),
        }))
      : [{ t: 'КУПЛЕТ', x: '', f: null, _key: randomId() }],
  );
  const [newSecType, setNewSecType] = useState(() => structOptions[0] || 'КУПЛЕТ');
  const [uploadStatus, setUploadStatus] = useState<Record<string, string>>({});
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  /* Drag-and-drop секций песни (мышь, тач, стилус) */
  const [dragKey, setDragKey] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  if (!canEditSongs(me)) {
    return <Navigate to="/songs" replace />;
  }
  if (id && !existing) {
    return <Navigate to="/songs" replace />;
  }

  const updateSection = (idx: number, patch: Partial<DraftSection>) => {
    setSections((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const handleUpload = async (idx: number, secKey: string, file: File | undefined) => {
    if (!file) return;
    if (
      !/\.mp3$/i.test(file.name) ||
      (file.type && !/^audio\/(mpeg|mp3)$/i.test(file.type))
    ) {
      setUploadStatus((prev) => ({ ...prev, [secKey]: 'Можно загружать только файлы MP3' }));
      return;
    }

    setUploadStatus((prev) => ({ ...prev, [secKey]: 'Загрузка…' }));
    try {
      const uploaded = await uploadMp3(file);
      updateSection(idx, { f: { id: uploaded.id, url: uploaded.url, name: file.name } });
      setUploadStatus((prev) => {
        const next = { ...prev };
        delete next[secKey];
        return next;
      });
    } catch (error) {
      let msg = 'Не удалось загрузить файл';
      if (error instanceof ApiError) {
        if (error.code === 'too_large') {
          msg = 'Файл больше 4 МБ. Разместите его в облаке и вставьте ссылку (раздел «ССЫЛКА»)';
        } else if (error.code === 'not_mp3') {
          msg = 'Файл не похож на MP3';
        } else if (error.code === 'forbidden') {
          msg = 'Нет прав на загрузку файлов';
        } else if (error.code === 'storage_not_configured') {
          msg = 'Хранилище файлов (Vercel Blob) не подключено';
        }
      }
      setUploadStatus((prev) => ({ ...prev, [secKey]: msg }));
    }
  };

  const handleGripPointerDown = (e: React.PointerEvent<HTMLButtonElement>, key: string) => {
    e.preventDefault();
    setDragKey(key);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleGripPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragKey || !listRef.current) return;
    const y = e.clientY;
    const rows = Array.from(listRef.current.querySelectorAll<HTMLElement>('.es'));
    const fromIdx = sections.findIndex((s) => s._key === dragKey);
    if (fromIdx < 0) return;

    for (let i = 0; i < rows.length; i++) {
      if (i === fromIdx) continue;
      const rect = rows[i].getBoundingClientRect();
      if (y >= rect.top && y <= rect.bottom) {
        const insertBefore = y < rect.top + rect.height / 2;
        const targetIdx = insertBefore ? i : i + 1;
        const adjusted = targetIdx > fromIdx ? targetIdx - 1 : targetIdx;
        if (adjusted !== fromIdx) {
          setSections((prev) => {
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

  const endDrag = () => setDragKey(null);

  const handleSave = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setErr('Укажите название песни');
      return;
    }
    setSaving(true);
    setErr('');
    try {
      const targetId = existing ? existing.id : randomId();
      const who = me ? { id: me.id, name: me.name || me.email } : undefined;
      const cleanSections: SongSection[] = sections.map((s) => {
        const keepSpaces =
          isInstrumentalSection(s.t) || isLinkSection(s.t) || isFileSection(s.t);
        const out: SongSection = {
          t: s.t,
          x: keepSpaces ? s.x : s.x.replace(/(\[[^\]]+\])[ \t]+/g, '$1'),
        };
        if (s.f) out.f = s.f;
        return out;
      });
      const payload = {
        title: cleanTitle,
        alt,
        en,
        key: songKey,
        mode: songMode,
        bpm,
        sections: cleanSections,
        ...(existing ? { editedBy: who } : { addedBy: who }),
      };
      await writeDoc('set', 'songs', targetId, payload);
      navigate(`/songs/${targetId}`, { replace: true });
    } catch {
      setErr('Не удалось сохранить песню');
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    if (existing) navigate(`/songs/${existing.id}`);
    else navigate('/songs');
  };

  const handleDelete = async () => {
    if (!existing) return;
    if (!window.confirm('Удалить песню?')) return;
    await writeDoc('delete', 'songs', existing.id);
    navigate('/songs', { replace: true });
  };

  return (
    <div>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
        <h2>{existing ? 'Редактирование' : 'Новая песня'}</h2>
        <span className="row">
          <button type="button" data-a="cancel" onClick={handleCancel}>
            Отменить
          </button>
          <button
            type="button"
            className="p"
            data-a="save"
            disabled={saving}
            onClick={() => void handleSave()}
          >
            Сохранить
          </button>
        </span>
      </div>

      <label>Название *</label>
      <input
        data-f="title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />

      <label>Альтернативное название</label>
      <input data-f="alt" value={alt} onChange={(e) => setAlt(e.target.value)} />

      <label>Английское название</label>
      <input data-f="en" value={en} onChange={(e) => setEn(e.target.value)} />

      <div className="row" style={{ flexWrap: 'nowrap' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <label>Тональность</label>
          <select
            data-f="key"
            value={songKey}
            onChange={(e) => setSongKey(e.target.value)}
          >
            <option value="">—</option>
            {KEYS.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <label>Лад</label>
          <select
            data-f="mode"
            value={songMode}
            onChange={(e) => setSongMode(e.target.value as SongMode)}
          >
            <option value="major">Major</option>
            <option value="minor">Minor</option>
          </select>
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <label>BPM</label>
          <input
            data-f="bpm"
            inputMode="numeric"
            value={bpm}
            onChange={(e) => setBpm(e.target.value.replace(/\D/g, ''))}
          />
        </div>
      </div>

      <div className="m" style={{ marginBottom: 8 }}>
        Аккорды пишите в квадратных скобках перед слогом: [Am]Я жив надеждой. «Си» — H, «си-бемоль» — Bb.
      </div>

      <div ref={listRef}>
        {sections.map((sec, idx) => {
          const typeOptions = Array.from(new Set([...structOptions, sec.t]));
          const isDragging = dragKey === sec._key;
          return (
            <div
              key={sec._key}
              className={`es${isDragging ? ' dragging' : ''}`}
              data-row={idx}
            >
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className="row" style={{ flexWrap: 'nowrap', gap: 2 }}>
                  <button
                    type="button"
                    className="grip"
                    data-grip={idx}
                    title="Перетащите, чтобы поменять местами"
                    aria-label="Перетащить"
                    onPointerDown={(e) => handleGripPointerDown(e, sec._key)}
                    onPointerMove={handleGripPointerMove}
                    onPointerUp={endDrag}
                    onPointerCancel={endDrag}
                  >
                    <i className="ico ico-grip" />
                  </button>
                  <select
                    style={{ width: 'auto' }}
                    data-s={idx}
                    data-f="t"
                    value={sec.t}
                    onChange={(e) => updateSection(idx, { t: e.target.value })}
                  >
                    {typeOptions.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </span>
                <button
                  type="button"
                  className="d"
                  data-a="rm"
                  data-v={idx}
                  aria-label="Удалить раздел"
                  onClick={() =>
                    setSections((prev) => prev.filter((_, i) => i !== idx))
                  }
                >
                  <i className="ico ico-x" />
                </button>
              </div>

              {isLinkSection(sec.t) ? (
                <input
                  data-s={idx}
                  data-f="x"
                  placeholder="Вставьте ссылку https://..."
                  value={sec.x}
                  onChange={(e) => updateSection(idx, { x: e.target.value })}
                  style={{ marginTop: 8 }}
                />
              ) : isFileSection(sec.t) ? (
                <div className="row" style={{ marginTop: 8 }}>
                  <label className="row" style={{ cursor: 'pointer' }}>
                    <span className="upload-btn">Загрузить песню (MP3)</span>
                    <input
                      type="file"
                      accept=".mp3,audio/mpeg"
                      data-up={idx}
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        void handleUpload(idx, sec._key, file);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <span className="m" id={`fn${idx}`}>
                    {uploadStatus[sec._key] ?? (sec.f ? sec.f.name : 'Файл не выбран')}
                  </span>
                  {sec.f && (
                    <button
                      type="button"
                      className="td"
                      data-a="rmf"
                      data-v={idx}
                      title="Убрать файл"
                      onClick={() => updateSection(idx, { f: null })}
                    >
                      <i className="ico ico-x" />
                    </button>
                  )}
                </div>
              ) : (
                <textarea
                  data-s={idx}
                  data-f="x"
                  value={sec.x}
                  onChange={(e) => updateSection(idx, { x: e.target.value })}
                />
              )}
            </div>
          );
        })}
      </div>

      <div className="row">
        <select
          id="ns"
          style={{ width: 'auto', margin: 0 }}
          value={newSecType}
          onChange={(e) => setNewSecType(e.target.value)}
        >
          {structOptions.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <button
          type="button"
          data-a="add"
          onClick={() =>
            setSections((prev) => [
              ...prev,
              { t: newSecType, x: '', f: null, _key: randomId() },
            ])
          }
        >
          + Раздел
        </button>
      </div>

      <div className="err" style={{ marginTop: 8 }}>
        {err}
      </div>

      <div className="row">
        <button
          type="button"
          className="p"
          data-a="save"
          disabled={saving}
          onClick={() => void handleSave()}
        >
          Сохранить
        </button>
        <button type="button" data-a="cancel" onClick={handleCancel}>
          Отмена
        </button>
        {existing && (
          <button
            type="button"
            className="d"
            data-a="del"
            onClick={() => void handleDelete()}
          >
            Удалить
          </button>
        )}
      </div>
    </div>
  );
}
