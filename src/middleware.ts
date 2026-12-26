import { defineMiddleware } from 'astro:middleware';
import { isAdminRole, isSuperAdminRole, loadSessionContext } from './lib/auth';
import { loadBrandingConfig } from './lib/branding';
import { getDefaultAdminPath, isPathDisabledForRole } from './lib/menu-config';
import { clearSessionCacheCookie } from './lib/session-cache';

export const onRequest = defineMiddleware(async (context, next) => {
  // Any mutating request invalidates the short-lived session context cookie
  // so subsequent page navigations always reflect fresh profile/house/badge/menu state.
  if (context.request.method !== 'GET' && context.request.method !== 'HEAD') {
    clearSessionCacheCookie(context.cookies);
  }

  const [session, branding] = await Promise.all([
    loadSessionContext(context.request, context.cookies),
    loadBrandingConfig(),
  ]);
  context.locals.session = session;
  context.locals.branding = branding;

  const { pathname } = context.url;
  const role = session.profile?.role ?? null;

  // Enforce superadmin-only routes
  if (
    pathname.startsWith('/admin/audit-log') ||
    pathname.startsWith('/admin/menu-config') ||
    pathname.startsWith('/api/admin/menu-config') ||
    pathname.startsWith('/api/admin/branding')
  ) {
    if (!role) {
      if (pathname.startsWith('/api/')) {
        return new Response('Autentikasi diperlukan.', { status: 401 });
      }
      return context.redirect('/admin/login');
    }
    if (!isSuperAdminRole(role)) {
      if (pathname.startsWith('/api/')) {
        return new Response('Akses khusus Superadmin.', { status: 403 });
      }
      return context.redirect(isAdminRole(role) ? getDefaultAdminPath(role, session.disabledMenus) : '/');
    }
  }

  // Enforce superadmin disabled-menu configuration on both page navigation and API endpoints
  if (role && isPathDisabledForRole(pathname, role, session.disabledMenus)) {
    if (pathname.startsWith('/api/')) {
      return new Response('Fitur atau menu ini sedang dinonaktifkan oleh Superadmin.', { status: 403 });
    }
    const fallback = isAdminRole(role) ? getDefaultAdminPath(role, session.disabledMenus) : '/';
    const msg = encodeURIComponent('Menu tersebut sedang dinonaktifkan oleh Superadmin.');
    return context.redirect(`${fallback}?error=${msg}`);
  }

  return next();
});
