import { defineMiddleware } from 'astro:middleware';
import { loadSessionContext } from './lib/auth';

export const onRequest = defineMiddleware(async (context, next) => {
  const session = await loadSessionContext(context.request, context.cookies);
  context.locals.session = session;
  return next();
});
