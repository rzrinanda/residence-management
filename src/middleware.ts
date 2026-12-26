import { defineMiddleware } from 'astro:middleware';
import { isAdminRole, isSuperAdminRole, loadSessionContext } from './lib/auth';
import { loadBrandingConfig, resolveBrandingConfig } from './lib/branding';
import { getDefaultAdminPath, isPathDisabledForRole } from './lib/menu-config';
import { clearSessionCacheCookie } from './lib/session-cache';

export const onRequest = defineMiddleware(async (context, next) => {
  // Any mutating request invalidates the short-lived session context cookie
  // so subsequent page navigations always reflect fresh profile/house/badge/menu state.
  if (context.request.method !== 'GET' && context.request.method !== 'HEAD') {
    clearSessionCacheCookie(context.cookies);
  }

  const { pathname } = context.url;
  const isApiPath = pathname.startsWith('/api/');

  const [session, branding] = await Promise.all([
    loadSessionContext(context.request, context.cookies),
    isApiPath ? Promise.resolve(resolveBrandingConfig(null)) : loadBrandingConfig(),
  ]);
  context.locals.session = session;
  context.locals.branding = branding;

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

  const response = await next();

  // Attach baseline HTTP security headers to every response
  // Use strict-origin-when-cross-origin (not no-referrer) so browsers send Origin/Referer on same-origin form POSTs
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

  // Prevent caching of authenticated HTML pages and API responses containing sensitive PII/financial data
  if (role && !response.headers.has('Cache-Control')) {
    response.headers.set('Cache-Control', 'private, no-store, max-age=0');
  }

  return response;
});
