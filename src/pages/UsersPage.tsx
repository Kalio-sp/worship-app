import { useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { ApiError, apiClient } from '../api/client';
import { Dropdown } from '../components/Dropdown';
import { Modal } from '../components/Modal';
import { useApp } from '../context/AppContext';
import { downloadUsersExcel } from '../domain/export';
import { randomId } from '../domain/files';
import {
  allRoles,
  canManageMember,
  hasNoRole,
  hasRole,
  isManager,
  memberRoles,
  primaryRole,
  rolesText,
  sameOrg,
} from '../domain/roles';
import type { Member, MemberUpdatePayload, Role } from '../types/models';

type UserModalState =
  | { kind: 'add' }
  | { kind: 'view'; id: string }
  | { kind: 'edit'; id: string }
  | { kind: 'confirmDelete'; id: string }
  | null;

function buildSelectOptions(items: string[], current?: string) {
  const list = current && !items.includes(current) ? [...items, current] : items;
  return [
    { value: '', label: '— не выбрано —' },
    ...list.map((x) => ({ value: x, label: x })),
  ];
}

function AddUserModal({ onClose }: { onClose: () => void }) {
  const { me, lists, writeDoc } = useApp();
  const isLeader = me?.role === 'leader';

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [city, setCity] = useState(isLeader ? me?.city || '' : '');
  const [church, setChurch] = useState(isLeader ? me?.church || '' : '');
  const [roles, setRoles] = useState<Role[]>([]);
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  const roleChoices = useMemo(
    () => allRoles(lists).filter(([k]) => k !== 'admin'),
    [lists],
  );

  const toggleRole = (r: Role) => {
    setRoles((prev) => (prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]));
  };

  const handleSave = async () => {
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    const primary = primaryRole(roles);
    if (!cleanName || !cleanEmail || !password || !primary) {
      setErr('Заполните обязательные поля: ФИО, логин, пароль и роль');
      return;
    }

    setSaving(true);
    setErr('');
    try {
      await writeDoc('set', 'members', randomId(), {
        email: cleanEmail,
        password,
        name: cleanName,
        roles,
        city: isLeader ? me?.city || '' : city,
        church: isLeader ? me?.church || '' : church,
      });
      onClose();
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code === 'dup_login') setErr('Такой логин уже существует');
        else if (error.code === 'dup_password')
          setErr('Такой пароль уже используется другим пользователем');
        else if (error.code === 'invalid')
          setErr('Проверьте поля (пароль — от 4 символов)');
        else setErr('Не удалось добавить пользователя');
      } else {
        setErr('Не удалось добавить пользователя');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal onClose={onClose} align="left">
      <h2>Добавить пользователя</h2>

      <label htmlFor="an">ФИО *</label>
      <input
        id="an"
        autoComplete="off"
        value={name}
        onChange={(e) => setName(e.target.value)}
      />

      <label htmlFor="ae">Логин *</label>
      <input
        id="ae"
        autoComplete="off"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />

      <label htmlFor="ap">Пароль *</label>
      <input
        id="ap"
        type="text"
        autoComplete="off"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />

      <label htmlFor="ac">Город</label>
      <Dropdown
        id="ac"
        fullWidth
        disabled={isLeader}
        label={city || '— не выбрано —'}
        value={city}
        options={buildSelectOptions(lists.cities || [], city)}
        onChange={setCity}
      />

      <label htmlFor="ah">Название Церкви</label>
      <Dropdown
        id="ah"
        fullWidth
        disabled={isLeader}
        label={church || '— не выбрано —'}
        value={church}
        options={buildSelectOptions(lists.churches || [], church)}
        onChange={setChurch}
      />

      <label>Роли * (можно несколько)</label>
      <div style={{ margin: '4px 0 12px' }}>
        {roleChoices.map(([k, label]) => (
          <label key={k} className="row chk-row">
            <input
              type="checkbox"
              style={{ width: 'auto', margin: 0 }}
              data-ar={k}
              checked={roles.includes(k)}
              onChange={() => toggleRole(k)}
            />{' '}
            {label}
          </label>
        ))}
      </div>

      <div className="err" id="aer">
        {err}
      </div>
      <div className="row">
        <button
          type="button"
          className="p"
          data-x="asave"
          disabled={saving}
          onClick={() => void handleSave()}
        >
          Добавить
        </button>
        <button type="button" data-x="close" onClick={onClose}>
          Отмена
        </button>
      </div>
    </Modal>
  );
}

function EditUserModal({
  member,
  onCancel,
  onSaved,
  onClose,
}: {
  member: Member;
  onCancel: () => void;
  onSaved: () => void;
  onClose: () => void;
}) {
  const { me, lists, writeDoc } = useApp();
  const isAdmin = me?.role === 'admin';
  const rolesLocked = !me || member.id === me.id || !canManageMember(me, member);

  const [name, setName] = useState(member.name || '');
  const [city, setCity] = useState(member.city || '');
  const [church, setChurch] = useState(member.church || '');
  const [roles, setRoles] = useState<Role[]>(() => memberRoles(member));
  const [email, setEmail] = useState(member.email || '');
  const [password, setPassword] = useState('');
  const [blocked, setBlocked] = useState(Boolean(member.blocked));
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  const roleChoices = useMemo(
    () => allRoles(lists).filter(([k]) => k !== 'admin' || member.role === 'admin'),
    [lists, member.role],
  );

  const canBlock = Boolean(me && member.id !== me.id && canManageMember(me, member));

  const toggleRole = (r: Role) => {
    setRoles((prev) => (prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]));
  };

  const handleSave = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || (password && password.length < 4)) {
      setErr('Проверьте никнейм и пароль (пароль — от 4 символов)');
      return;
    }

    const payload: MemberUpdatePayload = {
      name: name.trim(),
      city,
      church,
    };

    if (!rolesLocked) {
      if (!roles.length) {
        setErr('Выберите хотя бы одну роль');
        return;
      }
      payload.roles = roles;
      payload.role = primaryRole(roles);
    }

    if (canBlock) payload.blocked = blocked;
    if (cleanEmail !== member.email) payload.email = cleanEmail;
    if (password) payload.password = password;

    setSaving(true);
    setErr('');
    try {
      await writeDoc('update', 'members', member.id, payload);
      onSaved();
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code === 'dup_login') setErr('Этот никнейм уже занят');
        else if (error.code === 'dup_password')
          setErr('Такой пароль уже используется другим пользователем');
        else if (error.code === 'forbidden')
          setErr('Недостаточно прав для этого изменения');
        else setErr('Не удалось сохранить');
      } else {
        setErr('Не удалось сохранить');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal onClose={onClose} align="left">
      <h2>Редактирование</h2>
      <label htmlFor="mn">ФИО</label>
      <input id="mn" value={name} onChange={(e) => setName(e.target.value)} />

      <label htmlFor="mc">Город</label>
      <Dropdown
        id="mc"
        fullWidth
        disabled={!isAdmin}
        label={city || '— не выбрано —'}
        value={city}
        options={buildSelectOptions(lists.cities || [], city)}
        onChange={setCity}
      />

      <label htmlFor="mh">Церковь</label>
      <Dropdown
        id="mh"
        fullWidth
        disabled={!isAdmin}
        label={church || '— не выбрано —'}
        value={church}
        options={buildSelectOptions(lists.churches || [], church)}
        onChange={setChurch}
      />

      <label>Роли</label>
      <div style={{ margin: '4px 0 12px' }}>
        {roleChoices.map(([k, label]) => (
          <label key={k} className="row chk-row">
            <input
              type="checkbox"
              style={{ width: 'auto', margin: 0 }}
              data-r={k}
              checked={roles.includes(k)}
              disabled={rolesLocked || k === 'admin'}
              onChange={() => toggleRole(k)}
            />{' '}
            {label}
          </label>
        ))}
      </div>

      <label htmlFor="mle">Логин</label>
      <input id="mle" value={email} onChange={(e) => setEmail(e.target.value)} />

      <label htmlFor="mp">Новый пароль (оставьте пустым, чтобы не менять)</label>
      <input
        id="mp"
        type="text"
        autoComplete="off"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />

      {canBlock && (
        <label
          className="row"
          style={{ margin: '6px 0 12px', color: '#c62828', fontSize: 15, fontWeight: 600 }}
        >
          <input
            type="checkbox"
            id="mb"
            style={{ width: 'auto', margin: 0 }}
            checked={blocked}
            onChange={(e) => setBlocked(e.target.checked)}
          />{' '}
          Заблокировать пользователя
        </label>
      )}

      <div className="err" id="mer">
        {err}
      </div>

      <div className="row">
        <button
          type="button"
          className="p"
          data-x="save"
          disabled={saving}
          onClick={() => void handleSave()}
        >
          Сохранить
        </button>
        <button type="button" data-x="cancel" onClick={onCancel}>
          Отмена
        </button>
      </div>
    </Modal>
  );
}

export function UsersPage() {
  const { me, members, lists, writeDoc, showNotice } = useApp();
  const [cityFilter, setCityFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [sortKey, setSortKey] = useState<'id' | 'name'>('id');
  const [sortDir, setSortDir] = useState<1 | -1>(1);
  const [modalState, setModalState] = useState<UserModalState>(null);
  const [passwordsByEmail, setPasswordsByEmail] = useState<Record<string, string>>({});
  const [pwLoading, setPwLoading] = useState(false);

  const isAdmin = me?.role === 'admin';
  const viewMemberId = modalState?.kind === 'view' ? modalState.id : null;

  useEffect(() => {
    if (!isAdmin || !viewMemberId) return;
    let cancelled = false;
    setPwLoading(true);
    apiClient
      .exportUsers()
      .then(({ rows }) => {
        if (cancelled) return;
        const map: Record<string, string> = {};
        for (const r of rows) {
          if (r.email) map[r.email.toLowerCase()] = r.password || '';
        }
        setPasswordsByEmail(map);
      })
      .catch(() => {
        /* ignore */
      })
      .finally(() => {
        if (!cancelled) setPwLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin, viewMemberId]);

  if (!isManager(me)) {
    return <Navigate to="/songs" replace />;
  }

  const cities = useMemo(
    () =>
      Array.from(new Set(members.filter((m) => m.city).map((m) => m.city!))).sort((a, b) =>
        a.localeCompare(b, 'ru'),
      ),
    [members],
  );
  const activeCity = cityFilter && cities.includes(cityFilter) ? cityFilter : '';

  const roleEntries = useMemo(
    () => allRoles(lists).filter(([k]) => me?.role === 'admin' || k !== 'admin'),
    [lists, me?.role],
  );
  const activeRole =
    roleFilter && roleEntries.some(([k]) => k === roleFilter) ? roleFilter : '';

  const filtered = useMemo(() => {
    return members
      .filter(
        (m) =>
          (me!.role === 'admin' || (m.role !== 'admin' && sameOrg(m, me!))) &&
          (!activeCity || m.city === activeCity) &&
          (!activeRole || hasRole(m, activeRole)),
      )
      .sort((a, b) => {
        if (sortKey === 'id') return ((a.uid || 99) - (b.uid || 99)) * sortDir;
        const emptyDiff = Number(!a.name) - Number(!b.name);
        if (emptyDiff !== 0) return emptyDiff;
        return (a.name || '').localeCompare(b.name || '', 'ru') * sortDir;
      });
  }, [members, me, activeCity, activeRole, sortKey, sortDir]);

  const activeMember =
    modalState && 'id' in modalState
      ? members.find((m) => m.id === modalState.id) || null
      : null;

  const handleExportExcel = async () => {
    try {
      await downloadUsersExcel();
    } catch {
      alert('Не удалось получить список пользователей');
    }
  };

  const handleDeleteUser = async (id: string) => {
    try {
      await writeDoc('delete', 'members', id);
    } catch {
      /* ignore */
    }
    setModalState(null);
  };

  const renderSortArrows = (key: 'id' | 'name') => (
    <>
      <button
        type="button"
        className={`sa${sortKey === key && sortDir === 1 ? ' on' : ''}`}
        data-a="srt"
        data-v={`${key}:1`}
        aria-label="По возрастанию"
        onClick={() => {
          setSortKey(key);
          setSortDir(1);
        }}
      >
        <i className="ico ico-chevron-up" />
      </button>
      <button
        type="button"
        className={`sa${sortKey === key && sortDir === -1 ? ' on' : ''}`}
        data-a="srt"
        data-v={`${key}:-1`}
        aria-label="По убыванию"
        onClick={() => {
          setSortKey(key);
          setSortDir(-1);
        }}
      >
        <i className="ico ico-chevron-down" />
      </button>
    </>
  );

  return (
    <div>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
        <button
          type="button"
          className="p"
          data-a="addmodal"
          onClick={() => setModalState({ kind: 'add' })}
        >
          Добавить пользователя
        </button>
        {me?.role === 'admin' && (
          <button
            type="button"
            data-a="dlxls"
            onClick={() => void handleExportExcel()}
          >
            Скачать архив
          </button>
        )}
      </div>

      <h2>Список пользователей</h2>

      <div id="ul" style={{ marginTop: 12 }}>
        <div className="row" style={{ marginBottom: 8 }}>
          {me?.role === 'admin' && (
            <Dropdown
              filterStyle
              label={activeCity || 'Все города'}
              value={activeCity}
              optionAction="cset"
              options={[
                { value: '', label: 'Все города' },
                ...cities.map((c) => ({ value: c, label: c })),
              ]}
              onChange={setCityFilter}
            />
          )}
          <Dropdown
            filterStyle
            label={
              activeRole
                ? roleEntries.find(([k]) => k === activeRole)?.[1] || activeRole
                : 'Все роли'
            }
            value={activeRole}
            optionAction="rset"
            options={[
              { value: '', label: 'Все роли' },
              ...roleEntries.map(([k, l]) => ({ value: k, label: l })),
            ]}
            onChange={setRoleFilter}
          />
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="ut svt">
            <thead>
              <tr>
                <th>ID {renderSortArrows('id')}</th>
                <th>ФИО {renderSortArrows('name')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.map((m) => (
                <tr key={m.id}>
                  <td>{m.uid || '—'}</td>
                  <td>
                    {m.name || '—'}
                    {hasNoRole(m) && (
                      <>
                        {' '}
                        <button
                          type="button"
                          className="pbadge"
                          data-a="norole"
                          aria-label="Нет роли"
                          onClick={() =>
                            showNotice({
                              title: 'Необходимо пользователю установить роль!',
                              buttonLabel: 'Закрыть',
                            })
                          }
                        >
                          !
                        </button>
                      </>
                    )}
                  </td>
                  <td>
                    <button
                      type="button"
                      data-a="det"
                      data-v={m.id}
                      onClick={() => setModalState({ kind: 'view', id: m.id })}
                    >
                      Подробнее
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modalState?.kind === 'add' && (
        <AddUserModal onClose={() => setModalState(null)} />
      )}

      {modalState?.kind === 'view' && activeMember && (
        <Modal onClose={() => setModalState(null)} align="left">
          {[
            ['ID', activeMember.uid],
            ['ФИО', activeMember.name],
            ...(isAdmin
              ? [
                  ['Логин', activeMember.email],
                  [
                    'Пароль',
                    pwLoading
                      ? 'Загрузка…'
                      : passwordsByEmail[(activeMember.email || '').toLowerCase()] || '—',
                  ],
                ]
              : []),
            ['Город', activeMember.city],
            ['Церковь', activeMember.church],
            ['Роль', rolesText(activeMember)],
            [
              'Последний вход',
              activeMember.last ? new Date(activeMember.last).toLocaleString('ru-RU') : '',
            ],
          ].map(([label, val]) => (
            <div key={String(label)} style={{ margin: '8px 0' }}>
              <div className="detail-title">{label}</div>
              <div>{val || '—'}</div>
            </div>
          ))}
          <div className="row" style={{ marginTop: 14 }}>
            <button type="button" data-x="close" onClick={() => setModalState(null)}>
              Закрыть
            </button>
            {canManageMember(me, activeMember) && (
              <button
                type="button"
                data-x="edit"
                onClick={() => setModalState({ kind: 'edit', id: activeMember.id })}
              >
                Редактировать
              </button>
            )}
            {activeMember.id !== me?.id && canManageMember(me, activeMember) && (
              <button
                type="button"
                className="d"
                data-x="del"
                onClick={() =>
                  setModalState({ kind: 'confirmDelete', id: activeMember.id })
                }
              >
                Удалить пользователя
              </button>
            )}
          </div>
        </Modal>
      )}

      {modalState?.kind === 'edit' && activeMember && (
        <EditUserModal
          member={activeMember}
          onClose={() => setModalState(null)}
          onCancel={() => setModalState({ kind: 'view', id: activeMember.id })}
          onSaved={() => setModalState({ kind: 'view', id: activeMember.id })}
        />
      )}

      {modalState?.kind === 'confirmDelete' && activeMember && (
        <Modal onClose={() => setModalState(null)} align="left">
          <h2 style={{ fontSize: 18, marginBottom: 14 }}>
            Вы точно хотите удалить пользователя «{activeMember.name || activeMember.email}»?
          </h2>
          <div className="row">
            <button
              type="button"
              data-x="delyes"
              style={{
                background: '#c62828',
                borderColor: '#c62828',
                color: '#fff',
                minWidth: 80,
              }}
              onClick={() => void handleDeleteUser(activeMember.id)}
            >
              ДА
            </button>
            <button
              type="button"
              data-x="delno"
              style={{
                background: '#2e7d32',
                borderColor: '#2e7d32',
                color: '#fff',
                minWidth: 80,
              }}
              onClick={() => setModalState({ kind: 'view', id: activeMember.id })}
            >
              Нет
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
