import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../api/client';
import { Modal } from '../components/Modal';
import { PasswordInput } from '../components/PasswordInput';
import { ThemePicker } from '../components/ThemePicker';
import { useApp } from '../context/AppContext';
import { useToast } from '../context/ToastContext';
import { getStructList } from '../domain/chords';
import { cropAvatarToDataUrl } from '../domain/files';
import {
  ROLES,
  customRoles,
  hasRole,
  isManager,
  memberRoles,
  primaryRole,
  rolesText,
} from '../domain/roles';
import type { Lists, Member, MemberUpdatePayload, Role } from '../types/models';

type DeleteKind = 'role' | 'city' | 'church';
interface DeleteItem {
  kind: DeleteKind;
  value: string;
}

interface DeleteQueueState {
  nextLists: Lists;
  queue: DeleteItem[];
  reassignMemberId: string | null;
  selectedReplacement: string;
  reassignErr: string;
}

const DQ_LABELS: Record<DeleteKind, [string, string, string]> = {
  role: ['данная роль установлена', 'Сменить роль', 'Удалить роль'],
  city: ['данный город указан', 'Сменить город', 'Удалить город'],
  church: ['данная Церковь указана', 'Сменить Церковь', 'Удалить Церковь'],
};

function splitLines(text: string): string[] {
  return Array.from(
    new Set(
      text
        .split('\n')
        .map((x) => x.trim())
        .filter(Boolean),
    ),
  );
}

function SelectOptions({ items, current }: { items: string[]; current?: string }) {
  const list = current && !items.includes(current) ? [...items, current] : items;
  return (
    <>
      <option value="">— не выбрано —</option>
      {list.map((x) => (
        <option key={x} value={x}>
          {x}
        </option>
      ))}
    </>
  );
}

export function ProfilePage() {
  const { me, members, lists, writeDoc, logout } = useApp();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [name, setName] = useState(() => me?.name || '');
  const [city, setCity] = useState(() => me?.city || '');
  const [church, setChurch] = useState(() => me?.church || '');
  const [email, setEmail] = useState(() => me?.email || '');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  /* Поля справочников (только для Администратора) */
  const [citiesText, setCitiesText] = useState(() => (lists.cities || []).join('\n'));
  const [churchesText, setChurchesText] = useState(() => (lists.churches || []).join('\n'));
  const [rolesInputText, setRolesInputText] = useState(() => (lists.roles || []).join('\n'));
  const [structText, setStructText] = useState(() => getStructList(lists).join('\n'));
  const [listsMsg, setListsMsg] = useState('');
  const [structMsg, setStructMsg] = useState('');
  const [dq, setDq] = useState<DeleteQueueState | null>(null);

  useEffect(() => {
    if (!me) return;
    setName(me.name || '');
    setCity(me.city || '');
    setChurch(me.church || '');
    setEmail(me.email || '');
  }, [me?.id]);

  if (!me) return null;

  const isMgr = isManager(me);
  const isAdmin = me.role === 'admin';

  const handleAvatarChange = async (file: File | undefined) => {
    if (!file) return;
    try {
      const dataUrl = await cropAvatarToDataUrl(file);
      await writeDoc('update', 'members', me.id, { photo: dataUrl });
    } catch {
      /* ignore */
    }
  };

  const handleSaveProfile = async () => {
    const payload: MemberUpdatePayload = {
      name: name.trim(),
      city,
      church,
    };

    if (isMgr) {
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail || (password && password.length < 4)) {
        setErr('Проверьте никнейм и пароль (пароль — от 4 символов)');
        return;
      }
      if (cleanEmail !== me.email) payload.email = cleanEmail;
      if (password) payload.password = password;
    }

    setSaving(true);
    setErr('');
    try {
      await writeDoc('update', 'members', me.id, payload);
      setPassword('');
      showToast('Сохранено');
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code === 'dup_login') setErr('Этот никнейм уже занят');
        else if (error.code === 'dup_password')
          setErr('Такой пароль уже используется другим пользователем');
        else setErr('Не удалось сохранить');
      } else {
        setErr('Не удалось сохранить');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/', { replace: true });
  };

  /* Логика каскадного удаления значений справочника */
  const affectedUsers = (item: DeleteItem, list: Member[] = members): Member[] =>
    list.filter((m) =>
      item.kind === 'role'
        ? hasRole(m, item.value)
        : item.kind === 'city'
          ? m.city === item.value
          : m.church === item.value,
    );

  const advanceQueue = async (nextLists: Lists, queue: DeleteItem[], currentMembers: Member[]) => {
    const remaining = [...queue];
    while (remaining.length) {
      if (affectedUsers(remaining[0], currentMembers).length > 0) {
        setDq({
          nextLists,
          queue: remaining,
          reassignMemberId: null,
          selectedReplacement: '',
          reassignErr: '',
        });
        return;
      }
      remaining.shift();
    }
    setDq(null);
    await writeDoc('set', 'lists', 'main', nextLists);
    setListsMsg('Сохранено');
  };

  const handleSaveLists = async () => {
    if (!isAdmin) return;
    const baseRoleLabels = Object.values(ROLES) as string[];
    const nextLists: Lists = {
      ...lists,
      cities: splitLines(citiesText),
      churches: splitLines(churchesText),
      roles: splitLines(rolesInputText).filter((x) => !baseRoleLabels.includes(x)),
    };

    const queue: DeleteItem[] = [];
    (lists.cities || [])
      .filter((x) => !nextLists.cities.includes(x))
      .forEach((value) => queue.push({ kind: 'city', value }));
    (lists.churches || [])
      .filter((x) => !nextLists.churches.includes(x))
      .forEach((value) => queue.push({ kind: 'church', value }));
    customRoles(lists)
      .filter((x) => !nextLists.roles.includes(x))
      .forEach((value) => queue.push({ kind: 'role', value }));

    await advanceQueue(nextLists, queue, members);
  };

  const cancelDeleteQueue = () => {
    if (!dq) return;
    const restore = (oldList: string[], newList: string[]) => {
      const res = [...newList];
      oldList.forEach((v, i) => {
        if (!newList.includes(v)) res.splice(Math.min(i, res.length), 0, v);
      });
      return res.join('\n');
    };
    setCitiesText(restore(lists.cities || [], dq.nextLists.cities));
    setChurchesText(restore(lists.churches || [], dq.nextLists.churches));
    setRolesInputText(restore(lists.roles || [], dq.nextLists.roles));
    setDq(null);
  };

  const replacementOptions = (state: DeleteQueueState): Array<[string, string]> => {
    const cur = state.queue[0];
    if (cur.kind === 'role') {
      const all: Array<[string, string]> = [
        ...Object.entries(ROLES),
        ...state.nextLists.roles.map((x): [string, string] => [x, x]),
      ];
      return all.filter(
        ([k]) =>
          k !== cur.value &&
          !state.queue.some((q) => q.kind === 'role' && q.value === k),
      );
    }
    const pool = cur.kind === 'city' ? state.nextLists.cities : state.nextLists.churches;
    return pool
      .filter(
        (x) =>
          x !== cur.value &&
          !state.queue.some((q) => q.kind === cur.kind && q.value === x),
      )
      .map((x): [string, string] => [x, x]);
  };

  const saveReassignment = async () => {
    if (!dq || !dq.reassignMemberId) return;
    if (!dq.selectedReplacement) {
      setDq({ ...dq, reassignErr: 'Выберите значение' });
      return;
    }
    const cur = dq.queue[0];
    const target = members.find((m) => m.id === dq.reassignMemberId);
    if (!target) return;

    let patch: MemberUpdatePayload;
    if (cur.kind === 'role') {
      const nextRoles = Array.from(
        new Set(
          memberRoles(target)
            .map((r) => (r === cur.value ? (dq.selectedReplacement as Role) : r))
            .filter(Boolean),
        ),
      );
      patch = { roles: nextRoles, role: primaryRole(nextRoles) };
    } else if (cur.kind === 'city') {
      patch = { city: dq.selectedReplacement };
    } else {
      patch = { church: dq.selectedReplacement };
    }

    await writeDoc('update', 'members', target.id, patch);
    const updatedMembers = members.map((m) =>
      m.id === target.id ? { ...m, ...patch } : m,
    );
    await advanceQueue(dq.nextLists, dq.queue, updatedMembers);
  };

  const forceDeleteCurrentItem = async () => {
    if (!dq) return;
    const cur = dq.queue[0];
    const users = affectedUsers(cur);
    let updatedMembers = [...members];

    for (const m of users) {
      let patch: MemberUpdatePayload;
      if (cur.kind === 'role') {
        const nextRoles = memberRoles(m).filter((r) => r && r !== cur.value);
        patch = { roles: nextRoles, role: primaryRole(nextRoles) || '', blocked: true };
      } else if (cur.kind === 'city') {
        patch = { city: '' };
      } else {
        patch = { church: '' };
      }
      await writeDoc('update', 'members', m.id, patch);
      updatedMembers = updatedMembers.map((x) => (x.id === m.id ? { ...x, ...patch } : x));
    }

    await advanceQueue(dq.nextLists, dq.queue.slice(1), updatedMembers);
  };

  const handleSaveStruct = async () => {
    if (!isAdmin) return;
    const st = splitLines(structText);
    if (!st.length) return;
    await writeDoc('set', 'lists', 'main', { ...lists, struct: st });
    setStructMsg('Сохранено');
  };

  const curDqItem = dq?.queue[0] || null;
  const dqReassignTarget =
    dq?.reassignMemberId ? members.find((m) => m.id === dq.reassignMemberId) || null : null;

  return (
    <div>
      <h2>Личный кабинет</h2>
      <div className="row" style={{ margin: '12px 0' }}>
        {me.photo ? (
          <img className="ava" src={me.photo} alt="" />
        ) : (
          <div className="ava" />
        )}
        <label className="row" style={{ cursor: 'pointer' }}>
          <span className="upload-btn">Изменить фото</span>
          <input
            id="ph"
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(e) => void handleAvatarChange(e.target.files?.[0])}
          />
        </label>
      </div>

      <label>ID пользователя</label>
      <input value={me.uid || '—'} disabled />

      <label htmlFor="nm">ФИО</label>
      <input id="nm" value={name} onChange={(e) => setName(e.target.value)} />

      <label htmlFor="ct">Город</label>
      <select
        id="ct"
        disabled={!isAdmin}
        value={city}
        onChange={(e) => setCity(e.target.value)}
      >
        <SelectOptions items={lists.cities || []} current={city} />
      </select>

      <label htmlFor="ch">Название Церкви</label>
      <select
        id="ch"
        disabled={!isAdmin}
        value={church}
        onChange={(e) => setChurch(e.target.value)}
      >
        <SelectOptions items={lists.churches || []} current={church} />
      </select>

      <label>Роль</label>
      <input value={rolesText(me)} disabled />

      <ThemePicker />

      {isMgr ? (
        <>
          <label htmlFor="em">Логин</label>
          <input id="em" value={email} onChange={(e) => setEmail(e.target.value)} />
          <label htmlFor="pw">Новый пароль (оставьте пустым, чтобы не менять)</label>
          <PasswordInput
            id="pw"
            autoComplete="new-password"
            value={password}
            onChange={setPassword}
          />
        </>
      ) : (
        <>
          <label>Логин</label>
          <input value={me.email} disabled />
        </>
      )}

      <div className="err">{err}</div>
      <div className="row">
        <button
          type="button"
          className="p"
          data-a="saveP"
          disabled={saving}
          onClick={() => void handleSaveProfile()}
        >
          Сохранить
        </button>
        <button type="button" data-a="out" onClick={() => void handleLogout()}>
          Выйти
        </button>
      </div>

      {isAdmin && (
        <>
          <h2 style={{ marginTop: 28 }}>Справочники</h2>
          <div className="sh">
            Города <span className="m">(по одному в строке)</span>
          </div>
          <textarea
            id="lc"
            style={{ minHeight: 90, fontFamily: 'inherit' }}
            value={citiesText}
            onChange={(e) => {
              setCitiesText(e.target.value);
              setListsMsg('');
            }}
          />

          <div className="sh">
            Названия Церквей <span className="m">(по одному в строке)</span>
          </div>
          <textarea
            id="lh"
            style={{ minHeight: 90, fontFamily: 'inherit' }}
            value={churchesText}
            onChange={(e) => {
              setChurchesText(e.target.value);
              setListsMsg('');
            }}
          />

          <div className="sh">
            Роли{' '}
            <span className="m">(по одному в строке; добавляются к пяти основным)</span>
          </div>
          <textarea
            id="lr"
            style={{ minHeight: 90, fontFamily: 'inherit' }}
            value={rolesInputText}
            onChange={(e) => {
              setRolesInputText(e.target.value);
              setListsMsg('');
            }}
          />

          <div className="row">
            <button
              type="button"
              className="p"
              data-a="savel"
              onClick={() => void handleSaveLists()}
            >
              Сохранить справочники
            </button>
            <span className="m" id="lm">
              {listsMsg}
            </span>
          </div>

          <h2 style={{ marginTop: 28 }}>Структура песни</h2>
          <label htmlFor="lst">Разделы (по одному в строке)</label>
          <textarea
            id="lst"
            style={{ minHeight: 140, fontFamily: 'inherit' }}
            value={structText}
            onChange={(e) => {
              setStructText(e.target.value);
              setStructMsg('');
            }}
          />
          <div className="row">
            <button
              type="button"
              className="p"
              data-a="savest"
              onClick={() => void handleSaveStruct()}
            >
              Сохранить структуру
            </button>
            <span className="m" id="lsm">
              {structMsg}
            </span>
          </div>
        </>
      )}

      {dq && curDqItem && (
        <Modal onClose={cancelDeleteQueue} align="center">
          {dqReassignTarget ? (
            <>
              <h2 style={{ fontSize: 18, marginBottom: 10 }}>
                {DQ_LABELS[curDqItem.kind][1]}: {dqReassignTarget.name || dqReassignTarget.email}
              </h2>
              {(() => {
                const opts = replacementOptions(dq);
                return opts.length ? (
                  <div style={{ display: 'inline-block', textAlign: 'left', margin: '4px 0 10px' }}>
                    {opts.map(([k, l]) => (
                      <label
                        key={k}
                        className="row"
                        style={{ margin: '6px 0', justifyContent: 'flex-start', color: 'var(--fg)' }}
                      >
                        <input
                          type="radio"
                          name="dqv"
                          value={k}
                          style={{ width: 'auto', margin: 0 }}
                          checked={dq.selectedReplacement === k}
                          onChange={() =>
                            setDq({ ...dq, selectedReplacement: k, reassignErr: '' })
                          }
                        />{' '}
                        {l}
                      </label>
                    ))}
                  </div>
                ) : (
                  <p className="m">Нет доступных значений</p>
                );
              })()}
              <div className="err" id="dqe">
                {dq.reassignErr}
              </div>
              <div className="row">
                {replacementOptions(dq).length > 0 && (
                  <button
                    type="button"
                    className="p"
                    data-x="dq_save"
                    onClick={() => void saveReassignment()}
                  >
                    Сохранить
                  </button>
                )}
                <button
                  type="button"
                  data-x="dq_back"
                  onClick={() =>
                    setDq({
                      ...dq,
                      reassignMemberId: null,
                      selectedReplacement: '',
                      reassignErr: '',
                    })
                  }
                >
                  Отменить
                </button>
              </div>
            </>
          ) : (
            <>
              <h2 style={{ fontSize: 18, marginBottom: 6 }}>
                Обратите внимание, что {DQ_LABELS[curDqItem.kind][0]} у следующих пользователей:
              </h2>
              <div className="m" style={{ marginBottom: 10 }}>
                «{curDqItem.value}»
              </div>
              {affectedUsers(curDqItem).map((m) => (
                <div
                  key={m.id}
                  className="row"
                  style={{ justifyContent: 'space-between', margin: '6px 0' }}
                >
                  <span>{m.name || m.email}</span>
                  <button
                    type="button"
                    data-x="dq_chg"
                    onClick={() =>
                      setDq({
                        ...dq,
                        reassignMemberId: m.id,
                        selectedReplacement: '',
                        reassignErr: '',
                      })
                    }
                  >
                    {DQ_LABELS[curDqItem.kind][1]}
                  </button>
                </div>
              ))}
              <div className="row" style={{ marginTop: 14 }}>
                <button
                  type="button"
                  className="d"
                  data-x="dq_del"
                  onClick={() => void forceDeleteCurrentItem()}
                >
                  {DQ_LABELS[curDqItem.kind][2]}
                </button>
                <button type="button" data-x="dq_cancel" onClick={cancelDeleteQueue}>
                  Отмена
                </button>
              </div>
            </>
          )}
        </Modal>
      )}
    </div>
  );
}
