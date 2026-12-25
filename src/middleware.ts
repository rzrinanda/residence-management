import { defineMiddleware } from 'astro:middleware';
import { isAdminRole, isSuperAdminRole, loadSessionContext } from './lib/auth';
import { isPathDisabledForRole } from './lib/menu-config';
import { clearSessionCacheCookie } from './lib/session-cache';

export const onRequest = defineMiddleware(async (context, next) => {
  // Any mutating request invalidates the short-lived session context cookie
  // so subsequent page navigations always reflect fresh profile/house/badge/menu state.
  if (context.request.method !== 'GET' && context.request.method !== 'HEAD') {
    clearSessionCacheCookie(context.cookies);
  }

  const session = await loadSessionContext(context.request, context.cookies);
  context.locals.session = session;

  const { pathname } = context.url;
  const role = session.profile?.role ?? null;

  // Enforce superadmin-only routes
  if (
    pathname.startsWith('/admin/audit-log') ||
    pathname.startsWith('/admin/menu-config') ||
    pathname.startsWith('/api/admin/menu-config')
  ) {
    if (!role) {
      return context.redirect('/admin/login');
    }
    if (!isSuperAdminRole(role)) {
      if (pathname.startsWith('/api/')) {
        return new Response('Akses khusus Superadmin.', { status: 403 });
      }
      return context.redirect(isAdminRole(role) ? '/admin/rumah' : '/');
    }
  }

  // Enforce superadmin disabled-menu configuration on GET page navigation
  if (
    (context.request.method === 'GET' || context.request.method === 'HEAD') &&
    !pathname.startsWith('/api/') &&
    role &&
    isPathDisabledForRole(pathname, role, session.disabledMenus)
  ) {
    const fallback =
      isAdminRole(role) && !session.disabledMenus.includes('admin_rumah')
        ? '/admin/rumah'
        : '/';
    const msg = encodeURIComponent('Menu tersebut sedang dinonaktifkan oleh Superadmin.');
    return context.redirect(`${fallback}?error=${msg}`);
  }

  return next();
});
