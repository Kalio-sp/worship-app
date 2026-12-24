import type { BaseRole, Lists, Member, Role, Service } from '../types/models';

export const ROLES: Record<BaseRole, string> = {
  admin: 'Администратор',
  leader: 'Лидер',
  host: 'Ведущий',
  singer: 'Певец (Левит)',
  musician: 'Музыкант',
};

export const ROLE_PRIORITY: BaseRole[] = ['admin', 'leader', 'host', 'singer', 'musician'];

export function memberRoles(m: Pick<Member, 'roles' | 'role'>): Role[] {
  return m.roles && m.roles.length ? m.roles : m.role ? [m.role] : [];
}

export function hasRole(m: Pick<Member, 'roles' | 'role'> | null | undefined, r: Role): boolean {
  if (!m) return false;
  return memberRoles(m).includes(r);
}

export function primaryRole(roles: Role[]): Role {
  return ROLE_PRIORITY.find((r) => roles.includes(r)) || roles[0] || '';
}

export function rolesText(m: Pick<Member, 'roles' | 'role'>): string {
  return memberRoles(m)
    .map((r) => ROLES[r as BaseRole] || r)
    .filter(Boolean)
    .join(', ');
}

export function hasNoRole(m: Pick<Member, 'roles' | 'role'>): boolean {
  return memberRoles(m).length === 0;
}

export function customRoles(lists: Lists): string[] {
  const baseLabels = Object.values(ROLES) as string[];
  return (lists.roles || []).filter((x) => !baseLabels.includes(x));
}

export function allRoles(lists: Lists): Array<[Role, string]> {
  return [
    ...(Object.entries(ROLES) as Array<[Role, string]>),
    ...customRoles(lists).map((x): [Role, string] => [x, x]),
  ];
}

export function sameOrg(
  a: { city?: string; church?: string },
  b: { city?: string; church?: string },
): boolean {
  return (a.city || '') === (b.city || '') && (a.church || '') === (b.church || '');
}

export function canEditSongs(me: Member | null): boolean {
  return Boolean(me && (me.role === 'admin' || me.role === 'leader' || me.canEdit));
}

export function isManager(me: Member | null): boolean {
  return Boolean(me && (me.role === 'admin' || me.role === 'leader'));
}

export function canManageMember(me: Member | null, target: Member): boolean {
  if (!me) return false;
  return !(target.role === 'admin' && me.role !== 'admin');
}

export function canManageServices(me: Member | null): boolean {
  return Boolean(me && (['admin', 'leader', 'host'] as BaseRole[]).some((r) => hasRole(me, r)));
}

export function membersInScope(me: Member, members: Member[], role: Role): Member[] {
  return members.filter((m) => hasRole(m, role) && (me.role === 'admin' || sameOrg(me, m)));
}

export function ownsService(me: Member | null, s: Service, members: Member[]): boolean {
  if (!me) return false;
  if (me.role === 'admin' || s.by === me.id || (s.host && s.host.id === me.id)) return true;
  if (me.role !== 'leader') return false;
  const creator = members.find((m) => m.id === s.by);
  return Boolean(creator && hasRole(creator, 'host') && sameOrg(creator, me));
}

export function isServiceVisible(me: Member | null, s: Service): boolean {
  if (!me) return false;
  return me.role === 'admin' || sameOrg(s, me);
}

export function serviceOrgForHost(
  me: Member,
  members: Member[],
  hostId: string,
): { city: string; church: string } {
  const host = members.find((z) => z.id === hostId);
  const src: { city?: string; church?: string } = me.role === 'admin' ? host || {} : me;
  return { city: src.city || '', church: src.church || '' };
}

export function isParticipant(me: Member | null, s: Service): boolean {
  if (!me) return false;
  return (
    (Boolean(s.host) && s.host!.id === me.id) ||
    (s.musicians || []).some((x) => x.id === me.id) ||
    (s.singers || []).some((x) => x.id === me.id) ||
    (s.extra || []).some((e) => e.people.some((x) => x.id === me.id))
  );
}
