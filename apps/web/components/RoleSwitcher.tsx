'use client';
import { useEffect, useState } from 'react';

const ROLES = ['viewer', 'pv_analyst', 'pv_reviewer', 'pv_admin'] as const;

export function getCookie(name: string): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return m ? decodeURIComponent(m[1]!) : undefined;
}

/** Dev-only role selector. In production the role comes from a verified identity. */
export function RoleSwitcher() {
  const [role, setRole] = useState<string>('pv_analyst');
  useEffect(() => {
    setRole(getCookie('pv_role') ?? 'pv_analyst');
  }, []);
  const onChange = (value: string) => {
    document.cookie = `pv_role=${value}; path=/; max-age=86400`;
    setRole(value);
    // Reload so server components + middleware re-evaluate.
    window.location.reload();
  };
  return (
    <label className="flex items-center gap-2 text-xs text-slate-500">
      role (dev):
      <select
        className="rounded border border-slate-300 bg-white px-2 py-1 text-slate-700"
        value={role}
        onChange={(e) => onChange(e.target.value)}
      >
        {ROLES.map((r) => (
          <option key={r} value={r}>
            {r}
          </option>
        ))}
      </select>
    </label>
  );
}
