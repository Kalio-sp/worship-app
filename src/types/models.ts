export type BaseRole = 'admin' | 'leader' | 'host' | 'singer' | 'musician';
export type Role = BaseRole | (string & {});

export type ThemeMode = 'default' | 'auto' | 'light' | 'dark';
export type AccentKey =
  | 'orange'
  | 'red'
  | 'green'
  | 'blue'
  | 'yellow'
  | 'teal'
  | 'black'
  | 'white'
  | 'brown';

export interface UserRef {
  id: string;
  name: string;
}

export interface Member {
  id: string;
  email: string;
  name: string;
  role: Role;
  roles: Role[];
  canEdit?: boolean;
  uid?: number;
  city?: string;
  church?: string;
  blocked?: boolean;
  last?: string;
  theme?: ThemeMode;
  accent?: AccentKey;
  seen?: Record<string, number>;
}

export interface MemberCreatePayload {
  email: string;
  password: string;
  name: string;
  roles: Role[];
  city?: string;
  church?: string;
}

export interface MemberUpdatePayload {
  name?: string;
  theme?: ThemeMode;
  accent?: AccentKey;
  seen?: Record<string, number>;
  city?: string;
  church?: string;
  roles?: Role[];
  role?: Role;
  canEdit?: boolean;
  blocked?: boolean;
  email?: string;
  password?: string;
}

export interface SongFile {
  id: string;
  url: string;
  name: string;
}

export interface SongSection {
  t: string;
  x: string;
  f?: SongFile | null;
}

export type SongMode = 'major' | 'minor';

export interface Song {
  id: string;
  title: string;
  alt?: string;
  en?: string;
  key?: string;
  mode?: SongMode;
  bpm?: string;
  sections: SongSection[];
  addedBy?: UserRef;
  editedBy?: UserRef;
}

export interface ServiceExtra {
  role: string;
  people: UserRef[];
}

export interface ServiceSong {
  id: string;
  title: string;
  key?: string;
}

export interface Service {
  id: string;
  title: string;
  date: string;
  time?: string;
  host: UserRef | null;
  musicians: UserRef[];
  singers: UserRef[];
  extra?: ServiceExtra[];
  songs: ServiceSong[];
  comment?: string;
  by?: string;
  created?: number;
  city?: string;
  church?: string;
  edited?: {
    at: number;
    by: string;
  };
}

export interface Lists {
  cities: string[];
  churches: string[];
  roles: string[];
  struct?: string[];
}

export type CollectionName = 'members' | 'songs' | 'services' | 'lists';
export type DbOp = 'set' | 'update' | 'delete';

export interface SyncSameResponse {
  same: true;
  rev: number;
  me: { id: string };
}

export interface SyncFullResponse {
  same?: false;
  rev: number;
  me: { id: string };
  members: Record<string, Omit<Member, 'id'>>;
  songs: Record<string, Omit<Song, 'id'>>;
  services: Record<string, Omit<Service, 'id'>>;
  lists: Record<string, Lists>;
}

export type SyncResponse = SyncSameResponse | SyncFullResponse;

export interface ExportUserRow {
  uid: number | string;
  name: string;
  city: string;
  church: string;
  email: string;
  password: string;
}
