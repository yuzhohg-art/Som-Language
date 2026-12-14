import { useState, useRef, useEffect } from 'react';
import { Bell, Globe, LogOut, Menu, Moon, ShieldCheck, Sun, User, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { ALL_LANGUAGES } from '../types';

export function Navbar() {
  const {
    profile,
    isAdmin,
    siteSettings,
    view,
    setView,
    logout,
    unreadCount,
    theme,
    toggleTheme,
    language,
    setLanguage,
    t,
  } = useApp();

  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setAccountOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const navLinkClass = (active: boolean) =>
    `text-sm font-medium whitespace-nowrap shrink-0 pb-0.5 transition-colors border-b-2 ${
      active
        ? 'text-slate-900 dark:text-white border-sky-600'
        : 'text-slate-600 dark:text-slate-300 border-transparent hover:text-slate-900 dark:hover:text-white'
    }`;

  const activeLanguages = ALL_LANGUAGES.filter((l) =>
    siteSettings.supportedLanguages.includes(l.code)
  );

  return (
    <header className="sticky top-0 z-40 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-element Brand Wordmark */}
        <button
          onClick={() => setView('home')}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-sky-600 rounded"
        >
          {siteSettings.logoUrl ? (
            <img
              src={siteSettings.logoUrl}
              alt={siteSettings.siteName}
              referrerPolicy="no-referrer"
              className="w-7 h-7 rounded object-cover"
            />
          ) : null}
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
            {siteSettings.siteName}
          </span>
        </button>

        {/* Zone 2: 4–5 Clean Single-Line Nav Links */}
        <nav className="hidden md:flex items-center gap-7" aria-label="Main navigation">
          <button onClick={() => setView('courses')} className={navLinkClass(view === 'courses')}>
            {t('nav.courses')}
          </button>
          {siteSettings.features.communityEnabled && (
            <button onClick={() => setView('community')} className={navLinkClass(view === 'community')}>
              {t('nav.community')}
            </button>
          )}
          {siteSettings.features.certificatesEnabled && (
            <button onClick={() => setView('verify')} className={navLinkClass(view === 'verify')}>
              {t('nav.verify')}
            </button>
          )}
          {profile && (
            <button
              onClick={() => setView('student_dashboard')}
              className={navLinkClass(view === 'student_dashboard')}
            >
              {t('nav.dashboard')}
            </button>
          )}
          {isAdmin && (
            <button
              onClick={() => setView('admin_dashboard')}
              className={navLinkClass(view === 'admin_dashboard')}
            >
              {t('nav.admin')}
            </button>
          )}
        </nav>

        {/* Zone 3: Single Primary Action / Account Trigger */}
        <div className="flex items-center gap-2 shrink-0" ref={dropdownRef}>
          {profile ? (
            <div className="relative">
              <button
                onClick={() => setAccountOpen((o) => !o)}
                className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                aria-expanded={accountOpen}
              >
                {profile.photoURL ? (
                  <img
                    src={profile.photoURL}
                    alt={profile.displayName}
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-full object-cover"
                  />
                ) : (
                  <User className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                )}
                <span className="text-sm font-medium text-slate-900 dark:text-slate-100 max-w-[130px] truncate hidden sm:inline">
                  {profile.displayName}
                </span>
                {unreadCount > 0 && (
                  <span className="text-xs font-mono tabular-nums font-semibold text-sky-600 dark:text-sky-400">
                    ({unreadCount})
                  </span>
                )}
              </button>

              {accountOpen && (
                <div className="absolute end-0 mt-2 w-64 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg py-2 z-50">
                  <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {profile.displayName}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {profile.email}
                    </p>
                    <p className="text-xs font-medium text-sky-600 dark:text-sky-400 mt-1">
                      {isAdmin ? 'Super Administrator' : `Student · Level ${profile.level}`}
                    </p>
                  </div>

                  <button
                    onClick={() => {
                      setAccountOpen(false);
                      setView('student_dashboard');
                    }}
                    className="w-full px-4 py-2.5 text-left text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between"
                  >
                    <span className="flex items-center gap-2">
                      <Bell className="w-4 h-4" />
                      {t('nav.dashboard')}
                    </span>
                    {unreadCount > 0 && (
                      <span className="text-xs font-mono tabular-nums text-sky-600 dark:text-sky-400">
                        {unreadCount} new
                      </span>
                    )}
                  </button>

                  {isAdmin && (
                    <button
                      onClick={() => {
                        setAccountOpen(false);
                        setView('admin_dashboard');
                      }}
                      className="w-full px-4 py-2.5 text-left text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2"
                    >
                      <ShieldCheck className="w-4 h-4 text-sky-600" />
                      {t('nav.admin')}
                    </button>
                  )}

                  <div className="px-4 py-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5" />
                      Language
                    </span>
                    <select
                      value={language}
                      onChange={(e) => setLanguage(e.target.value)}
                      className="text-xs bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded px-2 py-1 border border-slate-200 dark:border-slate-700"
                    >
                      {activeLanguages.map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          {lang.nativeName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    onClick={toggleTheme}
                    className="w-full px-4 py-2 text-left text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between"
                  >
                    <span className="flex items-center gap-2">
                      {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
                      {theme === 'light' ? 'Dark Mode' : 'Light Mode'}
                    </span>
                  </button>

                  <div className="border-t border-slate-100 dark:border-slate-800 mt-1 pt-1">
                    <button
                      onClick={() => {
                        setAccountOpen(false);
                        logout();
                      }}
                      className="w-full px-4 py-2 text-left text-sm text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-2"
                    >
                      <LogOut className="w-4 h-4" />
                      {t('nav.signOut')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <button
              onClick={() => setView('auth')}
              style={{ backgroundColor: siteSettings.accentColor || '#0284c7' }}
              className="px-4 py-2 text-sm font-semibold text-white rounded-lg hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
            >
              {t('nav.signIn')}
            </button>
          )}

          {/* Mobile Menu Trigger */}
          <button
            onClick={() => setMenuOpen((o) => !o)}
            className="md:hidden p-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Toggle navigation menu"
          >
            {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Responsive Mobile Navigation Drawer */}
      {menuOpen && (
        <div className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-4 space-y-2">
          <button
            onClick={() => {
              setView('courses');
              setMenuOpen(false);
            }}
            className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900"
          >
            {t('nav.courses')}
          </button>
          {siteSettings.features.communityEnabled && (
            <button
              onClick={() => {
                setView('community');
                setMenuOpen(false);
              }}
              className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900"
            >
              {t('nav.community')}
            </button>
          )}
          {siteSettings.features.certificatesEnabled && (
            <button
              onClick={() => {
                setView('verify');
                setMenuOpen(false);
              }}
              className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900"
            >
              {t('nav.verify')}
            </button>
          )}
          {profile && (
            <button
              onClick={() => {
                setView('student_dashboard');
                setMenuOpen(false);
              }}
              className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-900"
            >
              {t('nav.dashboard')}
            </button>
          )}
          {isAdmin && (
            <button
              onClick={() => {
                setView('admin_dashboard');
                setMenuOpen(false);
              }}
              className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-sky-600 dark:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-900"
            >
              {t('nav.admin')}
            </button>
          )}
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between px-3">
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="text-sm bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-lg px-3 py-1.5 border border-slate-200 dark:border-slate-700"
            >
              {activeLanguages.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.nativeName}
                </option>
              ))}
            </select>
            <button
              onClick={toggleTheme}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-sm text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
              {theme === 'light' ? 'Dark' : 'Light'}
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
