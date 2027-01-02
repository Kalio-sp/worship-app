import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, apiClient } from '../api/client';
import { getUpcomingServices, isServiceNew } from '../domain/chords';
import type {
  CollectionName,
  DbOp,
  Lists,
  Member,
  Service,
  Song,
} from '../types/models';
import { useTheme } from './ThemeContext';

export interface NoticeModalState {
  title: string;
  danger?: boolean;
  buttonLabel?: string;
}

export interface PickSongState {
  songId: string;
  key: string;
}

export interface DraftServiceSong {
  _uid: string;
  id: string;
  title: string;
  key: string;
}

export interface ServiceListDraftState {
  serviceId: string;
  songs: DraftServiceSong[];
  replaceIdx: number | null;
}

interface AppContextValue {
  ready: boolean;
  me: Member | null;
  members: Member[];
  songs: Song[];
  services: Service[];
  lists: Lists;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  openFolder: string | null;
  setOpenFolder: (letter: string | null) => void;
  notice: NoticeModalState | null;
  showNotice: (n: NoticeModalState) => void;
  closeNotice: () => void;
  pickSong: PickSongState | null;
  openPickSong: (songId: string, key: string) => void;
  closePickSong: () => void;
  serviceListDraft: ServiceListDraftState | null;
  setServiceListDraft: React.Dispatch<React.SetStateAction<ServiceListDraftState | null>>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: (force?: boolean) => Promise<void>;
  writeDoc: (op: DbOp, c: CollectionName, id: string, data?: unknown) => Promise<void>;
  uploadMp3: (file: File) => Promise<{ id: string; url: string }>;
  markServiceSeen: (serviceId: string) => void;
  showBlockedNotice: (role?: string) => void;
  showNotRegisteredNotice: () => void;
}

const EMPTY_LISTS: Lists = { cities: [], churches: [], roles: [] };

const AppContext = createContext<AppContextValue | null>(null);

function recordToArray<T extends { id: string }>(rec: Record<string, Omit<T, 'id'>> | undefined): T[] {
  if (!rec) return [];
  return Object.entries(rec).map(([id, data]) => ({ id, ...data }) as T);
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const { syncFromMember } = useTheme();
  const [ready, setReady] = useState(false);
  const [meId, setMeId] = useState<string | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [songs, setSongs] = useState<Song[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [lists, setLists] = useState<Lists>(EMPTY_LISTS);
  const [searchQuery, setSearchQuery] = useState('');
  const [openFolder, setOpenFolder] = useState<string | null>(null);
  const [notice, setNotice] = useState<NoticeModalState | null>(null);
  const [pickSong, setPickSong] = useState<PickSongState | null>(null);
  const [serviceListDraft, setServiceListDraft] = useState<ServiceListDraftState | null>(null);

  const revRef = useRef<number>(-1);
  const meIdRef = useRef<string | null>(null);
  const chainRef = useRef<Promise<void>>(Promise.resolve());
  const changesShownRef = useRef<boolean>(false);

  const me = useMemo(
    () => (meId ? members.find((m) => m.id === meId) || null : null),
    [meId, members],
  );

  const showNotice = useCallback((n: NoticeModalState) => setNotice(n), []);
  const closeNotice = useCallback(() => setNotice(null), []);

  const showBlockedNotice = useCallback((role?: string) => {
    setNotice({
      title: `Ваш аккаунт заблокирован, обратитесь к ${role === 'leader' ? 'Администратору' : 'Лидеру служения'}!`,
      danger: true,
      buttonLabel: 'Понятно',
    });
  }, []);

  const showNotRegisteredNotice = useCallback(() => {
    setNotice({
      title: 'Вы не зарегистрированы!\nОбратитесь к лидеру служения!',
      danger: true,
      buttonLabel: 'Понятно',
    });
  }, []);

  const clearData = useCallback(() => {
    revRef.current = -1;
    meIdRef.current = null;
    setMeId(null);
    setMembers([]);
    setSongs([]);
    setServices([]);
    setLists(EMPTY_LISTS);
    setPickSong(null);
    setServiceListDraft(null);
  }, []);

  const doRefresh = useCallback(
    async (force: boolean) => {
      try {
        const res = await apiClient.sync(force ? -1 : revRef.current);
        meIdRef.current = res.me.id;
        setMeId(res.me.id);
        if (!res.same) {
          revRef.current = res.rev;
          const nextMembers = recordToArray<Member>(res.members);
          const nextSongs = recordToArray<Song>(res.songs);
          const nextServices = recordToArray<Service>(res.services);
          const mainLists = res.lists && res.lists.main;
          setMembers(nextMembers);
          setSongs(nextSongs);
          setServices(nextServices);
          setLists({
            cities: mainLists?.cities ?? [],
            churches: mainLists?.churches ?? [],
            roles: mainLists?.roles ?? [],
            struct: mainLists?.struct,
          });

          const currentMe = nextMembers.find((m) => m.id === res.me.id) || null;
          syncFromMember(currentMe);

          if (!changesShownRef.current && currentMe) {
            changesShownRef.current = true;
            if (getUpcomingServices(currentMe, nextServices).some((s) => isServiceNew(currentMe, s))) {
              setNotice({
                title: 'В служениях есть изменения, обязательно просмотрите!',
                buttonLabel: 'Понятно',
              });
            }
          }
        }
      } catch (err) {
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          const wasLoggedIn = meIdRef.current;
          clearData();
          if (wasLoggedIn && err.code === 'blocked') {
            showBlockedNotice(typeof err.data.role === 'string' ? err.data.role : undefined);
          }
        }
        /* При сетевой ошибке оставляем кэшированные данные */
      } finally {
        setReady(true);
      }
    },
    [clearData, showBlockedNotice, syncFromMember],
  );

  const refresh = useCallback(
    (force = false) => {
      chainRef.current = chainRef.current.then(() => doRefresh(force));
      return chainRef.current;
    },
    [doRefresh],
  );

  useEffect(() => {
    const fallbackTimer = window.setTimeout(() => setReady(true), 10000);
    void refresh(true).finally(() => window.clearTimeout(fallbackTimer));

    const pollMs = window.WL_POLL_MS || 15000;
    const intervalId = window.setInterval(() => {
      if (meIdRef.current && !document.hidden) {
        void refresh(false);
      }
    }, pollMs);

    const onVisibility = () => {
      if (meIdRef.current && !document.hidden) {
        void refresh(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearTimeout(fallbackTimer);
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [refresh]);

  const login = useCallback(
    async (email: string, password: string) => {
      await apiClient.login(email, password);
      changesShownRef.current = false;
      await refresh(true);
    },
    [refresh],
  );

  const logout = useCallback(async () => {
    try {
      await apiClient.logout();
    } catch {
      /* ignore */
    }
    changesShownRef.current = false;
    clearData();
  }, [clearData]);

  const writeDoc = useCallback(
    async (op: DbOp, c: CollectionName, id: string, data?: unknown) => {
      await apiClient.db(op, c, id, data);
      await refresh(true);
    },
    [refresh],
  );

  const uploadMp3 = useCallback((file: File) => apiClient.uploadMp3(file), []);

  const markServiceSeen = useCallback(
    (serviceId: string) => {
      if (!me) return;
      const svc = services.find((s) => s.id === serviceId);
      if (!svc || !svc.edited || !isServiceNew(me, svc)) return;
      const nextSeen = { ...(me.seen || {}), [serviceId]: svc.edited.at };
      setMembers((prev) =>
        prev.map((m) => (m.id === me.id ? { ...m, seen: nextSeen } : m)),
      );
      apiClient.db('update', 'members', me.id, { seen: nextSeen }).catch(() => {});
    },
    [me, services],
  );

  const openPickSong = useCallback((songId: string, key: string) => {
    setPickSong({ songId, key });
  }, []);
  const closePickSong = useCallback(() => setPickSong(null), []);

  const value = useMemo<AppContextValue>(
    () => ({
      ready,
      me,
      members,
      songs,
      services,
      lists,
      searchQuery,
      setSearchQuery,
      openFolder,
      setOpenFolder,
      notice,
      showNotice,
      closeNotice,
      pickSong,
      openPickSong,
      closePickSong,
      serviceListDraft,
      setServiceListDraft,
      login,
      logout,
      refresh,
      writeDoc,
      uploadMp3,
      markServiceSeen,
      showBlockedNotice,
      showNotRegisteredNotice,
    }),
    [
      ready,
      me,
      members,
      songs,
      services,
      lists,
      searchQuery,
      openFolder,
      notice,
      showNotice,
      closeNotice,
      pickSong,
      openPickSong,
      closePickSong,
      serviceListDraft,
      setServiceListDraft,
      login,
      logout,
      refresh,
      writeDoc,
      uploadMp3,
      markServiceSeen,
      showBlockedNotice,
      showNotRegisteredNotice,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
