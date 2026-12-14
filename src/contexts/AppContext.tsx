import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  ALL_LANGUAGES,
  AppView,
  Category,
  DEFAULT_SITE_SETTINGS,
  NotificationItem,
  SiteSettings,
  UserProfile,
} from '../types';
import { auth, googleProvider, isSuperAdminEmail } from '../lib/firebase';
import {
  ensureUserProfile,
  fetchCategories,
  fetchSiteSettings,
  fetchUserNotifications,
  logAnalyticsEvent,
  markNotificationRead,
  updateOwnUserProfile,
} from '../lib/db';
import { getLangDirection, translate } from '../i18n/translations';
import { formatFriendlyError } from '../lib/errors';

interface AppContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  profile: UserProfile | null;
  isAdmin: boolean;
  siteSettings: SiteSettings;
  categories: Category[];
  notifications: NotificationItem[];
  unreadCount: number;
  language: string;
  dir: 'ltr' | 'rtl';
  theme: 'light' | 'dark';
  view: AppView;
  activeCourseId: string | null;
  activeVerifyId: string;
  authError: string | null;
  setView: (view: AppView, opts?: { courseId?: string | null; verifyId?: string }) => void;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  setLanguage: (lang: string) => void;
  toggleTheme: () => void;
  setTheme: (theme: 'light' | 'dark') => void;
  refreshSiteSettings: () => Promise<void>;
  refreshCategories: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  markNotifRead: (id: string) => Promise<void>;
  setProfileState: React.Dispatch<React.SetStateAction<UserProfile | null>>;
  getIdToken: () => Promise<string | null>;
  t: (key: string) => string;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [siteSettings, setSiteSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [categories, setCategories] = useState<Category[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [authError, setAuthError] = useState<string | null>(null);

  const [language, setLanguageState] = useState<string>(() => {
    return localStorage.getItem('som_lang') || 'en';
  });

  const [theme, setThemeState] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('som_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  const [view, setViewState] = useState<AppView>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('verify')) return 'verify';
    return 'home';
  });

  const [activeCourseId, setActiveCourseId] = useState<string | null>(null);
  const [activeVerifyId, setActiveVerifyId] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('verify') || '';
  });

  const isAdmin = Boolean(
    firebaseUser && isSuperAdminEmail(firebaseUser.email, firebaseUser.emailVerified)
  );

  // Sync theme to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('som_theme', theme);
  }, [theme]);

  // Sync RTL / LTR direction & lang attribute
  const dir = getLangDirection(language);
  useEffect(() => {
    document.documentElement.dir = dir;
    document.documentElement.lang = language;
    localStorage.setItem('som_lang', language);
  }, [dir, language]);

  // Sync brand accent color from siteSettings
  useEffect(() => {
    if (siteSettings.accentColor) {
      document.documentElement.style.setProperty('--brand-accent', siteSettings.accentColor);
    }
    if (siteSettings.siteName) {
      document.title = `${siteSettings.siteName} — Global Free Online Learning Platform`;
    }
  }, [siteSettings]);

  const refreshSiteSettings = useCallback(async () => {
    const data = await fetchSiteSettings();
    setSiteSettings(data);
  }, []);

  const refreshCategories = useCallback(async () => {
    try {
      const cats = await fetchCategories();
      setCategories(cats);
    } catch {
      setCategories([]);
    }
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (!firebaseUser) {
      setNotifications([]);
      return;
    }
    try {
      const items = await fetchUserNotifications(firebaseUser.uid);
      setNotifications(items);
    } catch {
      setNotifications([]);
    }
  }, [firebaseUser]);

  const refreshProfile = useCallback(async () => {
    if (!firebaseUser) {
      setProfile(null);
      return;
    }
    const p = await ensureUserProfile(firebaseUser, language);
    setProfile(p);
  }, [firebaseUser, language]);

  // Initial public config fetch
  useEffect(() => {
    refreshSiteSettings();
    refreshCategories();
    logAnalyticsEvent('page_view', window.location.pathname || '/');
  }, [refreshSiteSettings, refreshCategories]);

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          const p = await ensureUserProfile(user, localStorage.getItem('som_lang') || 'en');
          setProfile(p);
          if (p.preferredLanguage && ALL_LANGUAGES.some((l) => l.code === p.preferredLanguage)) {
            setLanguageState(p.preferredLanguage);
          }
          if (p.themePreference === 'dark' || p.themePreference === 'light') {
            setThemeState(p.themePreference);
          }
          const items = await fetchUserNotifications(user.uid).catch(() => []);
          setNotifications(items);
          const userIsAdmin = isSuperAdminEmail(user.email, user.emailVerified);
          if (!userIsAdmin && p.onboardingCompleted === false) {
            setViewState((prev) =>
              prev === 'home' || prev === 'auth' || prev === 'student_dashboard'
                ? 'onboarding'
                : prev
            );
          }
        } catch (err) {
          console.error('Error loading user profile:', err);
        }
      } else {
        setProfile(null);
        setNotifications([]);
      }
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  const setView = useCallback(
    (nextView: AppView, opts?: { courseId?: string | null; verifyId?: string }) => {
      if (nextView === 'admin_dashboard' && !isAdmin) {
        setViewState('home');
        return;
      }
      if (opts?.courseId !== undefined) setActiveCourseId(opts.courseId);
      if (opts?.verifyId !== undefined) setActiveVerifyId(opts.verifyId);
      setViewState(nextView);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      logAnalyticsEvent('page_view', `/${nextView}`, {
        userId: firebaseUser?.uid,
        courseId: opts?.courseId || undefined,
      });
    },
    [firebaseUser?.uid, isAdmin]
  );

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      if (result.user) {
        setFirebaseUser(result.user);
        const p = await ensureUserProfile(result.user, language);
        setProfile(p);
        if (isSuperAdminEmail(result.user.email, result.user.emailVerified)) {
          setViewState('admin_dashboard');
        } else if (p.onboardingCompleted === false) {
          setViewState('onboarding');
        } else {
          setViewState('student_dashboard');
        }
      }
    } catch (err: unknown) {
      const msg = formatFriendlyError(err, 'Google Sign-In failed. Please try again.');
      setAuthError(msg);
      throw new Error(msg);
    }
  }, [language]);

  const logout = useCallback(async () => {
    await signOut(auth);
    setProfile(null);
    setNotifications([]);
    setViewState('home');
  }, []);

  const setLanguage = useCallback(
    (lang: string) => {
      setLanguageState(lang);
      if (firebaseUser) {
        updateOwnUserProfile(firebaseUser.uid, { preferredLanguage: lang }).catch(() => {});
      }
    },
    [firebaseUser]
  );

  const setTheme = useCallback(
    (nextTheme: 'light' | 'dark') => {
      setThemeState(nextTheme);
      if (firebaseUser) {
        updateOwnUserProfile(firebaseUser.uid, { themePreference: nextTheme }).catch(() => {});
      }
    },
    [firebaseUser]
  );

  const toggleTheme = useCallback(() => {
    setTheme(theme === 'light' ? 'dark' : 'light');
  }, [theme, setTheme]);

  const markNotifRead = useCallback(async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    await markNotificationRead(id).catch(() => {});
  }, []);

  const getIdToken = useCallback(async () => {
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  }, []);

  const t = useCallback((key: string) => translate(language, key), [language]);
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <AppContext.Provider
      value={{
        authReady,
        firebaseUser,
        profile,
        isAdmin,
        siteSettings,
        categories,
        notifications,
        unreadCount,
        language,
        dir,
        theme,
        view,
        activeCourseId,
        activeVerifyId,
        authError,
        setView,
        signInWithGoogle,
        logout,
        setLanguage,
        toggleTheme,
        setTheme,
        refreshSiteSettings,
        refreshCategories,
        refreshProfile,
        refreshNotifications,
        markNotifRead,
        setProfileState: setProfile,
        getIdToken,
        t,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
