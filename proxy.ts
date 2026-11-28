import { createServerClient } from '@supabase/ssr';
import { DEMO_HEADER, DEMO_REFUSAL, blocksDemoApiWrite, isUniversalDemoUser } from '@/lib/demo/write-guard';
import { isGatedPath } from '@/lib/auth/gated-path';
import { NextResponse, type NextRequest } from 'next/server';

export async function proxy(request: NextRequest) {
  // Built from request.headers each time it is needed, never copied up front: a
  // session refresh rewrites the cookie header, and a stale copy would hand the
  // page the old single-use refresh token and sign the person out.
  const next = (demo = false) => {
    const headers = new Headers(request.headers);
    headers.delete(DEMO_HEADER); // never trust a client-sent copy
    if (demo) headers.set(DEMO_HEADER, '1');
    // Lets the app layout tell which page a blocked bar is asking for (see lib/billing/paywall.ts).
    headers.set('x-path-query', request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.next({ request: { headers } });
  };
  let response = next();

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (cookiesToSet) => {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = next();
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const { data: { user } } = await supabase.auth.getUser();

  if (isUniversalDemoUser(user)) {
    if (blocksDemoApiWrite(request.method, request.nextUrl.pathname))
      return NextResponse.json({ error: DEMO_REFUSAL }, { status: 403 });
    const marked = next(true);
    response.cookies.getAll().forEach((c) => marked.cookies.set(c));
    response = marked;
  }

  // Boundary rules live in isGatedPath: /app, /me and /setup, not /apple-icon or /setup-guide.
  if (!user && isGatedPath(request.nextUrl.pathname)) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.searchParams.set('next', request.nextUrl.pathname);
    return NextResponse.redirect(loginUrl);
  }

  return response;
}

export const config = {
  // sw.js and the manifest are excluded because the browser re-fetches the
  // service worker on every update check, and each pass through this proxy is a
  // full supabase.auth.getUser() network round trip. Neither file is ever
  // user-specific, and neither is an /app route, so the auth gate has nothing
  // to decide about them.
  matcher: [
    // A server action posted to an excluded path must not skip the demo marking above.
    { source: '/:path*', has: [{ type: 'header', key: 'next-action' }] },
    '/((?!_next/static|_next/image|favicon.ico|sw\\.js|manifest\\.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
