import { NextResponse, type NextRequest } from 'next/server';

/**
 * RBAC gate for the report review screen. Only pv_reviewer / pv_admin may open a
 * report for approval/submission. In dev the role is a cookie set by the role
 * switcher; in production this MUST be replaced with a verified identity
 * (JWT/OIDC) — see SECURITY.md. The orchestrator API independently enforces the
 * same permissions on the write endpoints (defense in depth).
 */
const ALLOWED = new Set(['pv_reviewer', 'pv_admin']);

export function middleware(req: NextRequest) {
  const role = req.cookies.get('pv_role')?.value;
  if (!role || !ALLOWED.has(role)) {
    const url = req.nextUrl.clone();
    url.pathname = '/cases';
    url.searchParams.set('forbidden', 'report-review');
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/reports/:id/review'],
};
