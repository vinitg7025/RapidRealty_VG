import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';

const PUBLIC_PROXY_HOSTS = new Set(['www.11estates.com', '11estates.com']);

function isProxiedFromPublicDomain(req: NextRequest): boolean {
  const rawForwardedHost =
    req.headers.get('x-forwarded-host') ||
    req.headers.get('x-original-host') ||
    req.headers.get('x-proxy-host') ||
    '';
  const forwardedHost = rawForwardedHost.split(',')[0].trim().toLowerCase().split(':')[0];
  const hostHeader = (req.headers.get('host') || '').toLowerCase().split(':')[0];

  if (forwardedHost && PUBLIC_PROXY_HOSTS.has(forwardedHost)) {
    return true;
  }
  if (!forwardedHost && PUBLIC_PROXY_HOSTS.has(hostHeader)) {
    return true;
  }
  return false;
}

export async function middleware(req: NextRequest) {
  const path = req.nextUrl.pathname;

  if (path.startsWith('/dashboard') || path.startsWith('/shortlists')) {
    const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
    if (!token) {
      const loginUrl = new URL('/auth/login', req.url);
      loginUrl.searchParams.set('callbackUrl', req.nextUrl.pathname + req.nextUrl.search);
      return NextResponse.redirect(loginUrl);
    }
    if (path.startsWith('/dashboard/team') && token.role !== 'ADMIN') {
      return NextResponse.redirect(new URL('/dashboard', req.url));
    }
  }

  const res = NextResponse.next();

  // Never allow CMS, auth, API, or preview views to be indexed on any host
  if (
    path.startsWith('/dashboard') ||
    path.startsWith('/shortlists') ||
    path.startsWith('/auth') ||
    path.startsWith('/api') ||
    req.nextUrl.searchParams.get('preview') === 'true'
  ) {
    res.headers.set('X-Robots-Tag', 'noindex, nofollow');
    return res;
  }

  // Subdomain canonical protection: direct requests to app.11estates.com (or preview hosts)
  // without the www.11estates.com proxy host header receive X-Robots-Tag: noindex, nofollow
  const hostHeader = (req.headers.get('host') || '').toLowerCase().split(':')[0];
  const isLocalhost = hostHeader === 'localhost' || hostHeader === '127.0.0.1';
  if (!isLocalhost && !isProxiedFromPublicDomain(req)) {
    res.headers.set('X-Robots-Tag', 'noindex, nofollow');
  }

  return res;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map)$).*)',
  ],
};
