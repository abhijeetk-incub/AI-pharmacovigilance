/**
 * Role-based access control. Regulatory approval/submission is restricted to
 * authorized PV roles. In dev, the role arrives via the `x-pv-role` header (the
 * web app has a role selector); in production this MUST come from a verified
 * identity (JWT/OIDC) — see SECURITY.md.
 */
export const ROLES = ['viewer', 'pv_analyst', 'pv_reviewer', 'pv_admin'] as const;
export type Role = (typeof ROLES)[number];

export type Permission =
  | 'case:read'
  | 'case:process'
  | 'report:read'
  | 'report:approve'
  | 'report:reject'
  | 'report:submit';

const PERMISSIONS: Record<Permission, readonly Role[]> = {
  'case:read': ['viewer', 'pv_analyst', 'pv_reviewer', 'pv_admin'],
  'case:process': ['pv_analyst', 'pv_admin'],
  'report:read': ['viewer', 'pv_analyst', 'pv_reviewer', 'pv_admin'],
  'report:approve': ['pv_reviewer', 'pv_admin'],
  'report:reject': ['pv_reviewer', 'pv_admin'],
  'report:submit': ['pv_admin'],
};

export function can(role: Role | undefined, perm: Permission): boolean {
  return !!role && PERMISSIONS[perm].includes(role);
}

export function isRole(x: unknown): x is Role {
  return typeof x === 'string' && (ROLES as readonly string[]).includes(x);
}

export function roleFromHeader(headerValue: unknown): Role | undefined {
  return isRole(headerValue) ? headerValue : undefined;
}
