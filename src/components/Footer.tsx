import { Globe, Moon, Sun } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { ALL_LANGUAGES } from '../types';

export function Footer() {
  const { siteSettings, setView, language, setLanguage, theme, toggleTheme, t } = useApp();
  const activeLanguages = ALL_LANGUAGES.filter((l) =>
    siteSettings.supportedLanguages.includes(l.code)
  );

  return (
    <footer className="bg-white dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800 mt-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-10 pb-10 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white mb-2">
              {siteSettings.siteName}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-sm">
              {siteSettings.tagline}
            </p>
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 mt-3">
              100% Free Education · Zero Subscriptions · Free Certificates
            </p>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Platform</h3>
            <ul className="space-y-2 text-sm text-slate-600 dark:text-slate-400">
              <li>
                <button
                  onClick={() => setView('courses')}
                  className="hover:text-slate-900 dark:hover:text-white transition-colors"
                >
                  {t('nav.courses')}
                </button>
              </li>
              <li>
                <button
                  onClick={() => setView('community')}
                  className="hover:text-slate-900 dark:hover:text-white transition-colors"
                >
                  {t('nav.community')}
                </button>
              </li>
              <li>
                <button
                  onClick={() => setView('verify')}
                  className="hover:text-slate-900 dark:hover:text-white transition-colors"
                >
                  {t('nav.verify')}
                </button>
              </li>
              <li>
                <button
                  onClick={() => setView('auth')}
                  className="hover:text-slate-900 dark:hover:text-white transition-colors"
                >
                  {t('nav.signIn')}
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Language & Appearance
            </h3>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2">
                <Globe className="w-4 h-4 text-slate-500" />
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none"
                  aria-label="Interface language"
                >
                  {activeLanguages.map((lang) => (
                    <option
                      key={lang.code}
                      value={lang.code}
                      className="bg-white dark:bg-slate-900"
                    >
                      {lang.nativeName} ({lang.name})
                    </option>
                  ))}
                </select>
              </label>

              <button
                onClick={toggleTheme}
                className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg px-3.5 py-2 transition-colors"
              >
                {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
                <span>{theme === 'light' ? 'Dark Mode' : 'Light Mode'}</span>
              </button>
            </div>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <p>
            © {new Date().getFullYear()} {siteSettings.siteName}. Open knowledge for everyone worldwide.
          </p>
          <p>Accessible · Multilingual · Always Free</p>
        </div>
      </div>
    </footer>
  );
}
