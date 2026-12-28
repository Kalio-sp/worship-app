import React, { useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Dropdown } from '../components/Dropdown';
import { Modal } from '../components/Modal';
import { PartBadge } from '../components/PartBadge';
import { useApp } from '../context/AppContext';
import { formatDateRu, formatSongKey, isServiceEnded, stripKeyMode } from '../domain/chords';
import { randomId } from '../domain/files';
import {
  canManageServices,
  customRoles,
  hasRole,
  isServiceVisible,
  membersInScope,
  ownsService,
  sameOrg,
  serviceOrgForHost,
} from '../domain/roles';
import type { Member, Service, UserRef } from '../types/models';

type ServiceModalState =
  | { kind: 'view'; id: string }
  | { kind: 'create' }
  | { kind: 'edit'; id: string }
  | { kind: 'confirmDelete'; id: string }
  | null;

const SERVICE_TIME_OPTIONS = (() => {
  const opts: Array<{ value: string; label: string }> = [{ value: '', label: '— не выбрано —' }];
  for (let mins = 6 * 60; mins <= 22 * 60; mins += 30) {
    const hh = String(Math.floor(mins / 60)).padStart(2, '0');
    const mm = String(mins % 60).padStart(2, '0');
    const val = `${hh}:${mm}`;
    opts.push({ value: val, label: val });
  }
  return opts;
})();

function DetailBox({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div
      style={{
        margin: '8px 0',
        border: '2px solid var(--chord)',
        borderRadius: 10,
        padding: '8px 12px',
      }}
    >
      <div className="detail-title">{label}</div>
      <div>{children}</div>
    </div>
  );
}

function PeopleList({ list }: { list: UserRef[] | undefined }) {
  if (!list || !list.length) return <>—</>;
  return (
    <>
      {list.map((x, i) => (
        <React.Fragment key={`${x.id}-${i}`}>
          {i > 0 && <br />}
          {x.name}
        </React.Fragment>
      ))}
    </>
  );
}

interface ServiceFormModalProps {
  existing?: Service;
  onClose: () => void;
  onSaved: (serviceId?: string) => void;
}

function ServiceFormModal({ existing, onClose, onSaved }: ServiceFormModalProps) {
  const { me, members, lists, songs: allSongs, writeDoc } = useApp();
  const extraRoleNames = useMemo(() => customRoles(lists), [lists]);

  const initialHostId = existing
    ? existing.host?.id || ''
    : me?.role === 'host'
      ? me.id
      : me && hasRole(me, 'host')
        ? me.id
        : '';

  const [title, setTitle] = useState(existing?.title || '');
  const [date, setDate] = useState(existing?.date || '');
  const [time, setTime] = useState(existing?.time || '');
  const [hostId, setHostId] = useState(initialHostId);
  const [musicianIds, setMusicianIds] = useState<string[]>(() =>
    (existing?.musicians || []).map((p) => p.id),
  );
  const [singerIds, setSingerIds] = useState<string[]>(() =>
    (existing?.singers || []).map((p) => p.id),
  );
  const [extraIds, setExtraIds] = useState<Record<string, string[]>>(() => {
    const map: Record<string, string[]> = {};
    for (const r of extraRoleNames) {
      const found = (existing?.extra || []).find((e) => e.role === r);
      map[r] = found ? found.people.map((p) => p.id) : [];
    }
    return map;
  });
  const [songs, setSongs] = useState(existing?.songs || []);
  const [comment, setComment] = useState(existing?.comment || '');
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  if (!me) return null;

  const hostOptions = useMemo(() => {
    const scoped = membersInScope(me, members, 'host');
    if (existing?.host && !scoped.some((m) => m.id === existing.host!.id)) {
      return [...scoped, { id: existing.host.id, name: existing.host.name, email: existing.host.name } as Member];
    }
    return scoped;
  }, [me, members, existing]);

  const refOrgMember = useMemo(() => {
    const hostMember =
      me.role === 'host'
        ? me
        : hostId
          ? members.find((z) => z.id === hostId) || null
          : null;
    return hostMember || (me.role === 'admin' ? null : me);
  }, [me, hostId, members]);

  const scopedForRole = (role: string) =>
    members.filter((m) => hasRole(m, role) && (!refOrgMember || sameOrg(m, refOrgMember)));

  const toggleId = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  const toUserRefs = (ids: string[], allowedRole: string): UserRef[] => {
    const allowedIds = new Set(scopedForRole(allowedRole).map((m) => m.id));
    return ids
      .filter((id) => allowedIds.has(id))
      .map((id) => {
        const m = members.find((z) => z.id === id);
        return m ? { id: m.id, name: m.name || m.email } : null;
      })
      .filter((x): x is UserRef => x !== null);
  };

  const removeSong = async (songId: string) => {
    if (!existing) return;
    if (isServiceEnded(existing) && me.role !== 'admin') return;
    if (!ownsService(me, existing, members)) return;
    const nextSongs = songs.filter((z) => z.id !== songId);
    setSongs(nextSongs);
    await writeDoc('update', 'services', existing.id, {
      songs: nextSongs,
      edited: { at: Date.now(), by: me.id },
    });
  };

  const handleSave = async () => {
    const cleanTitle = title.trim();
    if (!cleanTitle || !date) {
      setErr('Укажите название и дату служения');
      return;
    }

    const hostMember = hostId ? members.find((z) => z.id === hostId) : null;
    const hostRef: UserRef | null = hostId
      ? hostMember
        ? { id: hostMember.id, name: hostMember.name || hostMember.email }
        : existing?.host?.id === hostId
          ? existing.host
          : null
      : null;

    const payload = {
      title: cleanTitle,
      date,
      time,
      host: hostRef,
      musicians: toUserRefs(musicianIds, 'musician'),
      singers: toUserRefs(singerIds, 'singer'),
      extra: extraRoleNames
        .map((r) => ({ role: r, people: toUserRefs(extraIds[r] || [], r) }))
        .filter((e) => e.people.length > 0),
      comment: comment.replace(/\r\n?/g, '\n').replace(/[ \t\n]+$/, ''),
    };

    setSaving(true);
    setErr('');
    try {
      if (existing) {
        await writeDoc('update', 'services', existing.id, {
          ...payload,
          edited: { at: Date.now(), by: me.id },
        });
        onSaved(existing.id);
      } else {
        const newId = randomId();
        await writeDoc('set', 'services', newId, {
          ...payload,
          songs: [],
          created: Date.now(),
          by: me.id,
          ...serviceOrgForHost(me, members, hostId),
        });
        onSaved();
      }
    } catch {
      setErr('Не удалось сохранить служение');
    } finally {
      setSaving(false);
    }
  };

  const renderPicker = (
    label: string,
    role: string,
    selected: string[],
    onToggle: (id: string) => void,
    dataAttr: string,
  ) => {
    const list = scopedForRole(role);
    return (
      <div key={role}>
        <label>{label}</label>
        <div
          className="pk"
          data-prole={role}
          data-pa={dataAttr}
          style={{
            maxHeight: 140,
            overflow: 'auto',
            border: '1px solid var(--line)',
            borderRadius: 8,
            padding: '6px 10px',
            margin: '4px 0 12px',
          }}
        >
          {list.length ? (
            list.map((m) => (
              <label key={m.id} className="row chk-row">
                <input
                  type="checkbox"
                  style={{ width: 'auto', margin: 0 }}
                  {...{ [`data-${dataAttr}`]: m.id }}
                  checked={selected.includes(m.id)}
                  onChange={() => onToggle(m.id)}
                />{' '}
                {m.name || m.email}
              </label>
            ))
          ) : (
            <span className="m">Нет пользователей</span>
          )}
        </div>
      </div>
    );
  };

  return (
    <Modal onClose={onClose} align="left">
      <h2>{existing ? 'Редактировать служение' : 'Добавить служение'}</h2>
      <label htmlFor="st">Название служения *</label>
      <input
        id="st"
        autoComplete="off"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />

      <label htmlFor="sd">Дата служения *</label>
      <div className="date-box">
        <input
          id="sd"
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          onClick={(e) => {
            const el = e.currentTarget as HTMLInputElement & { showPicker?: () => void };
            if (typeof el.showPicker === 'function') {
              try {
                el.showPicker();
              } catch {
                /* ignore if picker already open or unsupported */
              }
            }
          }}
        />
        <span className="date-ico" aria-hidden="true">
          <i className="ico ico-calendar" />
        </span>
      </div>

      <label htmlFor="stm">Время служения</label>
      <select
        id="stm"
        value={time}
        onChange={(e) => setTime(e.target.value)}
      >
        {SERVICE_TIME_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>

      <label htmlFor="sh">Ведущий</label>
      <select
        id="sh"
        disabled={me.role === 'host'}
        value={hostId}
        onChange={(e) => setHostId(e.target.value)}
      >
        <option value="">— не выбран —</option>
        {hostOptions.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name || m.email}
          </option>
        ))}
      </select>

      {renderPicker('Музыканты', 'musician', musicianIds, (id) => setMusicianIds((p) => toggleId(p, id)), 'mus')}
      {renderPicker('Певцы / левиты', 'singer', singerIds, (id) => setSingerIds((p) => toggleId(p, id)), 'sg')}
      {extraRoleNames.map((r, k) =>
        renderPicker(
          r,
          r,
          extraIds[r] || [],
          (id) => setExtraIds((prev) => ({ ...prev, [r]: toggleId(prev[r] || [], id) })),
          `x${k}`,
        ),
      )}

      {existing && (
        <>
          <label>Песни</label>
          <div style={{ margin: '4px 0 12px' }}>
            {songs.length ? (
              songs.map((z, i) => {
                const fullSong = allSongs.find((x) => x.id === z.id);
                const displayKey = formatSongKey(z.key, fullSong?.mode);
                return (
                <div
                  key={`${z.id}-${i}`}
                  className="card row"
                  data-songrow=""
                  style={{ justifyContent: 'space-between', margin: '4px 0' }}
                >
                  <span style={{ fontSize: 14 }}>
                    <span className="nn">{i + 1}. </span>
                    {z.title}
                    {displayKey ? ` — ${displayKey}` : ''}
                  </span>
                  <button
                    type="button"
                    className="td"
                    data-x="svc_rmsong"
                    data-song={z.id}
                    aria-label="Удалить"
                    title="Удалить"
                    onClick={() => void removeSong(z.id)}
                  >
                    <i className="ico ico-x" />
                  </button>
                </div>
                );
              })
            ) : (
              <span className="m">Песен нет</span>
            )}
          </div>
        </>
      )}

      <label htmlFor="sc">Комментарии</label>
      <textarea
        id="sc"
        style={{ minHeight: 70, fontFamily: 'inherit' }}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
      />

      <div className="err" id="ser">
        {err}
      </div>

      <div className="row">
        {existing ? (
          <>
            <button
              type="button"
              className="p"
              data-x="svc_upd"
              disabled={saving}
              onClick={() => void handleSave()}
            >
              Сохранить
            </button>
            <button type="button" data-x="svc_no" onClick={() => onSaved(existing.id)}>
              Отмена
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="p"
              data-x="svc_save"
              disabled={saving}
              onClick={() => void handleSave()}
            >
              Добавить новое служение
            </button>
            <button type="button" data-x="close" onClick={onClose}>
              Отмена
            </button>
          </>
        )}
      </div>
    </Modal>
  );
}

export function ServicesPage() {
  const { me, members, services, songs: allSongs, writeDoc } = useApp();
  const [modalState, setModalState] = useState<ServiceModalState>(null);
  const [hostFilter, setHostFilter] = useState('');

  const allVisibleServices = useMemo(
    () =>
      services
        .filter((s) => isServiceVisible(me, s))
        .sort((a, b) => (b.created || 0) - (a.created || 0)),
    [services, me],
  );

  const hostFilterOptions = useMemo(() => {
    const map = new Map<string, string>();
    if (me) {
      for (const m of membersInScope(me, members, 'host')) {
        map.set(m.id, m.name || m.email);
      }
    }
    for (const s of allVisibleServices) {
      if (s.host?.id && !map.has(s.host.id)) {
        map.set(s.host.id, s.host.name);
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1], 'ru'));
  }, [me, members, allVisibleServices]);

  const activeHostId =
    hostFilter && hostFilterOptions.some(([id]) => id === hostFilter) ? hostFilter : '';

  const visibleServices = useMemo(
    () =>
      activeHostId
        ? allVisibleServices.filter((s) => s.host?.id === activeHostId)
        : allVisibleServices,
    [allVisibleServices, activeHostId],
  );

  if (!canManageServices(me)) {
    return <Navigate to="/songs" replace />;
  }

  const activeService =
    modalState && 'id' in modalState
      ? services.find((s) => s.id === modalState.id) || null
      : null;

  const confirmDelete = async (serviceId: string) => {
    await writeDoc('delete', 'services', serviceId);
    setModalState(null);
  };

  return (
    <div>
      <h2>Календарь служений</h2>
      <div className="row" style={{ margin: '12px 0', justifyContent: 'space-between' }}>
        <button
          type="button"
          className="p"
          data-a="svcadd"
          onClick={() => setModalState({ kind: 'create' })}
        >
          Добавить служение
        </button>
        {canManageServices(me) && (
          <Dropdown
            filterStyle
            label={
              activeHostId
                ? hostFilterOptions.find(([id]) => id === activeHostId)?.[1] || 'Все ведущие'
                : 'Все ведущие'
            }
            value={activeHostId}
            optionAction="hset"
            options={[
              { value: '', label: 'Все ведущие' },
              ...hostFilterOptions.map(([id, name]) => ({ value: id, label: name })),
            ]}
            onChange={setHostFilter}
          />
        )}
      </div>

      {visibleServices.length ? (
        <div style={{ overflowX: 'auto' }}>
          <table className="ut svt">
            <thead>
              <tr>
                <th>Дата</th>
                <th>Название</th>
                <th>Ведущий</th>
                <th />
                <th />
              </tr>
            </thead>
            <tbody>
              {visibleServices.map((s) => (
                <tr key={s.id}>
                  <td>
                    {formatDateRu(s.date)}
                    {s.time ? ` · ${s.time}` : ''}
                  </td>
                  <td>
                    {s.title}
                    {isServiceEnded(s) && (
                      <>
                        {' '}
                        <span className="m end-badge">Служение закончилось</span>
                      </>
                    )}
                  </td>
                  <td>{s.host ? s.host.name : '—'}</td>
                  <td>
                    <PartBadge service={s} />
                  </td>
                  <td>
                    <button
                      type="button"
                      data-a="svcdet"
                      data-v={s.id}
                      onClick={() => setModalState({ kind: 'view', id: s.id })}
                    >
                      Подробнее
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="m">
          {activeHostId ? 'У выбранного ведущего служений пока нет.' : 'Служений пока нет.'}
        </p>
      )}

      {modalState?.kind === 'view' && activeService && (
        <Modal onClose={() => setModalState(null)} align="left">
          <h2 style={{ fontSize: 18 }}>{activeService.title}</h2>
          {isServiceEnded(activeService) && (
            <div style={{ marginBottom: 6 }}>
              <span className="m end-badge">Служение закончилось</span>
            </div>
          )}
          <DetailBox label="Дата служения">{formatDateRu(activeService.date)}</DetailBox>
          {activeService.time && (
            <DetailBox label="Время служения">{activeService.time}</DetailBox>
          )}
          <DetailBox label="Название служения">{activeService.title}</DetailBox>
          <DetailBox label="Ведущий">
            {activeService.host ? activeService.host.name : '—'}
          </DetailBox>
          <DetailBox label="Музыканты">
            <PeopleList list={activeService.musicians} />
          </DetailBox>
          <DetailBox label="Певцы / левиты">
            <PeopleList list={activeService.singers} />
          </DetailBox>
          {(activeService.extra || []).map((ex, i) => (
            <DetailBox key={`${ex.role}-${i}`} label={ex.role}>
              <PeopleList list={ex.people} />
            </DetailBox>
          ))}
          <DetailBox label="Песни">
            {activeService.songs && activeService.songs.length ? (
              <ol className="svc-songs">
                {activeService.songs.map((z, i) => {
                  const fullSong = allSongs.find((x) => x.id === z.id);
                  const baseKey = stripKeyMode(z.key);
                  const displayKey = formatSongKey(baseKey, fullSong?.mode);
                  return (
                    <li key={`${z.id}-${i}`}>
                      <span>{i + 1}. </span>
                      <Link
                        to={`/songs/${z.id}`}
                        state={baseKey ? { initialKey: baseKey } : undefined}
                        className="svc-song-link"
                        onClick={() => setModalState(null)}
                      >
                        {z.title}
                      </Link>
                      {displayKey ? ` — ${displayKey}` : ''}
                    </li>
                  );
                })}
              </ol>
            ) : (
              '—'
            )}
          </DetailBox>
          {activeService.comment && (
            <DetailBox label="Комментарии">
              <div className="pre-comment">{activeService.comment}</div>
            </DetailBox>
          )}
          <div className="row" style={{ marginTop: 14 }}>
            <button type="button" data-x="close" onClick={() => setModalState(null)}>
              Закрыть
            </button>
            {(!isServiceEnded(activeService) || me?.role === 'admin') &&
              ownsService(me, activeService, members) && (
                <button
                  type="button"
                  data-x="svc_edit"
                  onClick={() => setModalState({ kind: 'edit', id: activeService.id })}
                >
                  Редактировать
                </button>
              )}
            {ownsService(me, activeService, members) && (
              <button
                type="button"
                className="d"
                data-x="svc_del"
                onClick={() =>
                  setModalState({ kind: 'confirmDelete', id: activeService.id })
                }
              >
                Удалить
              </button>
            )}
          </div>
        </Modal>
      )}

      {modalState?.kind === 'create' && (
        <ServiceFormModal
          onClose={() => setModalState(null)}
          onSaved={() => setModalState(null)}
        />
      )}

      {modalState?.kind === 'edit' && activeService && (
        <ServiceFormModal
          existing={activeService}
          onClose={() => setModalState(null)}
          onSaved={(savedId) =>
            setModalState(savedId ? { kind: 'view', id: savedId } : null)
          }
        />
      )}

      {modalState?.kind === 'confirmDelete' && activeService && (
        <Modal onClose={() => setModalState(null)} align="left">
          <h2 style={{ fontSize: 18, marginBottom: 14 }}>
            Вы точно хотите удалить это служение?
          </h2>
          <div className="row">
            <button
              type="button"
              data-x="svc_yes"
              style={{
                background: '#c62828',
                borderColor: '#c62828',
                color: '#fff',
                minWidth: 80,
              }}
              onClick={() => void confirmDelete(activeService.id)}
            >
              ДА
            </button>
            <button
              type="button"
              data-x="svc_no"
              style={{
                background: '#2e7d32',
                borderColor: '#2e7d32',
                color: '#fff',
                minWidth: 80,
              }}
              onClick={() => setModalState({ kind: 'view', id: activeService.id })}
            >
              Нет
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
