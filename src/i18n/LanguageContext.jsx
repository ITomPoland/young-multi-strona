import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { TRANSLATIONS } from './translations';

const COOKIE_NAME = 'ym_lang';
const LanguageContext = createContext(null);

function readCookie(name) {
  if (typeof document === 'undefined') return null;
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

function writeCookie(name, value) {
  if (typeof document === 'undefined') return;
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=31536000; SameSite=Lax`;
}

function detectClientFallbackLang() {
  const saved = readCookie(COOKIE_NAME);
  if (saved === 'pl' || saved === 'eng') return saved;
  if (typeof navigator !== 'undefined') {
    const langs = navigator.languages?.length ? navigator.languages : [navigator.language || ''];
    if (langs.some((l) => /^pl\b/i.test(l))) return 'pl';
  }
  return 'eng';
}

function resolveRoute(pathname) {
  const clean = (pathname || '/').replace(/\/+$/, '') || '/';
  if (clean === '/pl') return { isHome: true, lang: 'pl', canonicalPath: '/pl' };
  if (clean === '/eng' || clean === '/en') return { isHome: true, lang: 'eng', canonicalPath: '/eng' };
  if (clean === '/' || clean === '/index.html') {
    const lang = detectClientFallbackLang();
    return { isHome: true, lang, canonicalPath: `/${lang}` };
  }
  // Unknown route -> 404 (preserve language hint if nested under /pl/... or /eng/...)
  if (clean.startsWith('/pl/')) return { isHome: false, lang: 'pl', canonicalPath: null };
  if (clean.startsWith('/eng/') || clean.startsWith('/en/')) return { isHome: false, lang: 'eng', canonicalPath: null };
  return { isHome: false, lang: detectClientFallbackLang(), canonicalPath: null };
}

export function LanguageProvider({ children }) {
  const [route, setRoute] = useState(() =>
    typeof window !== 'undefined' ? resolveRoute(window.location.pathname) : { isHome: true, lang: 'pl', canonicalPath: '/pl' }
  );

  // Normalize "/" or "/en" to "/pl" or "/eng" without reloading (dev fallback when Worker isn't in front)
  useEffect(() => {
    if (!route.isHome || !route.canonicalPath) return;
    const currentClean = (window.location.pathname || '/').replace(/\/+$/, '') || '/';
    if (currentClean !== route.canonicalPath) {
      window.history.replaceState(null, '', `${route.canonicalPath}${window.location.search}${window.location.hash}`);
    }
  }, [route.isHome, route.canonicalPath]);

  // Listen to browser back/forward navigation between /pl and /eng
  useEffect(() => {
    const onPopState = () => setRoute(resolveRoute(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const t = TRANSLATIONS[route.lang] || TRANSLATIONS.pl;

  // Keep <html lang>, <title>, <meta>, canonical, and Open Graph synced to active language & route
  useEffect(() => {
    document.documentElement.lang = t.htmlLang;
    const setMeta = (selector, value) => {
      const el = document.querySelector(selector);
      if (el && value) el.setAttribute('content', value);
    };
    const isEng = route.lang === 'eng';
    const origin = window.location.origin;
    const title = route.isHome ? t.meta.title : t.meta.notFoundTitle;
    document.title = title;
    setMeta('meta[name="description"]', t.meta.description);
    setMeta('meta[property="og:title"]', title);
    setMeta('meta[property="og:description"]', t.meta.description);
    setMeta('meta[property="og:locale"]', isEng ? 'en_US' : 'pl_PL');
    setMeta('meta[name="twitter:title"]', title);
    setMeta('meta[name="twitter:description"]', t.meta.description);
    if (route.isHome) {
      const canonicalHref = `${origin}/${route.lang}`;
      setMeta('meta[property="og:url"]', canonicalHref);
      const canonical = document.querySelector('link[rel="canonical"]');
      if (canonical) canonical.setAttribute('href', canonicalHref);
    }
  }, [route.isHome, route.lang, t]);

  const setLang = useCallback(
    (nextLang) => {
      if (nextLang !== 'pl' && nextLang !== 'eng') return;
      writeCookie(COOKIE_NAME, nextLang);
      if (route.isHome) {
        const nextUrl = `/${nextLang}${window.location.search}${window.location.hash}`;
        window.history.pushState(null, '', nextUrl);
        setRoute({ isHome: true, lang: nextLang, canonicalPath: `/${nextLang}` });
      } else {
        // Keep 404 URL prefix synchronized with the active language (/pl/... <-> /eng/...)
        const path = window.location.pathname || '/';
        const rest = path.replace(/^\/(pl|eng|en)(?=\/|$)/, '');
        const nextUrl = `/${nextLang}${rest.startsWith('/') ? rest : `/${rest}`}${window.location.search}${window.location.hash}`;
        window.history.replaceState(null, '', nextUrl);
        setRoute((prev) => ({ ...prev, lang: nextLang }));
      }
    },
    [route.isHome]
  );

  const toggleLang = useCallback(() => {
    setLang(route.lang === 'pl' ? 'eng' : 'pl');
  }, [route.lang, setLang]);

  const value = useMemo(
    () => ({
      lang: route.lang,
      isHome: route.isHome,
      t,
      setLang,
      toggleLang
    }),
    [route.lang, route.isHome, t, setLang, toggleLang]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

// the hook lives with its provider
// eslint-disable-next-line react-refresh/only-export-components
export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used within LanguageProvider');
  return ctx;
}
