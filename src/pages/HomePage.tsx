import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  ClipboardCheck,
  Globe,
  MessageSquare,
  Moon,
  Search,
  Sun,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { ALL_LANGUAGES, Course, STANDARD_SUBJECTS } from '../types';
import { fetchPublishedCourses } from '../lib/db';

export function HomePage() {
  const {
    profile,
    isAdmin,
    siteSettings,
    categories,
    language,
    setLanguage,
    theme,
    toggleTheme,
    setView,
    t,
  } = useApp();

  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedSubject, setSelectedSubject] = useState<string>('ALL');

  useEffect(() => {
    let mounted = true;
    fetchPublishedCourses()
      .then((list) => {
        if (mounted) setCourses(list);
      })
      .catch(() => {
        if (mounted) setCourses([]);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const subjectNames =
    categories.length > 0 ? categories.map((c) => c.name) : [...STANDARD_SUBJECTS];

  const filteredCourses = courses.filter((c) => {
    const matchesSubject = selectedSubject === 'ALL' || c.category === selectedSubject;
    const q = searchTerm.trim().toLowerCase();
    const matchesSearch =
      !q ||
      c.title.toLowerCase().includes(q) ||
      c.description.toLowerCase().includes(q) ||
      c.category.toLowerCase().includes(q) ||
      c.language.toLowerCase().includes(q);
    return matchesSubject && matchesSearch;
  });

  const activeLanguages = ALL_LANGUAGES.filter((l) =>
    siteSettings.supportedLanguages.includes(l.code)
  );

  return (
    <div className="bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Hero Section (Split Architecture with Balanced Stretching) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-14 lg:pt-14 lg:pb-20">
        {/* Subtle Workspace Utility Row */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-8 mb-8 border-b border-slate-200 dark:border-slate-800">
          <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
            {t('hero.kicker')}
          </p>

          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-1.5">
              <Globe className="w-3.5 h-3.5 text-slate-500" />
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                aria-label="Select interface language"
                className="bg-transparent focus:outline-none"
              >
                {activeLanguages.map((lang) => (
                  <option key={lang.code} value={lang.code} className="bg-white dark:bg-slate-900">
                    {lang.nativeName}
                  </option>
                ))}
              </select>
            </label>

            <button
              onClick={toggleTheme}
              className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg px-3 py-1.5 transition-colors"
            >
              {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
              <span>{theme === 'light' ? 'Dark' : 'Light'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          {/* Left Hero Copy + Search */}
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <h1
              className="font-display font-bold tracking-tight text-slate-900 dark:text-white leading-[1.08]"
              style={{ fontSize: 'clamp(2.25rem, 3.8vw, 3.5rem)', textWrap: 'balance' }}
            >
              {siteSettings.heroTitle}
            </h1>

            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
              {siteSettings.heroSubtitle}
            </p>

            {/* Elegant Search Interface */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const el = document.getElementById('course-discovery');
                el?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="relative max-w-xl"
            >
              <Search className="w-4 h-4 text-slate-400 absolute start-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={t('hero.searchPlaceholder')}
                className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl ps-11 pe-28 py-3.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 shadow-xs"
              />
              <button
                type="submit"
                style={{ backgroundColor: siteSettings.accentColor || '#0284c7' }}
                className="absolute end-1.5 top-1.5 bottom-1.5 px-4 rounded-lg text-xs font-semibold text-white hover:opacity-90 transition-opacity"
              >
                Search
              </button>
            </form>

            {/* Primary CTA Row */}
            <div className="flex flex-wrap items-center gap-4 pt-1">
              <button
                onClick={() => setView('courses')}
                style={{ backgroundColor: siteSettings.accentColor || '#0284c7' }}
                className="px-5 py-3 rounded-xl text-sm font-semibold text-white hover:opacity-90 transition-opacity inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <span>{t('hero.exploreCourses')}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              {!profile ? (
                <button
                  onClick={() => setView('auth')}
                  className="px-5 py-3 rounded-xl text-sm font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  {t('hero.startLearning')}
                </button>
              ) : (
                <button
                  onClick={() => setView(isAdmin ? 'admin_dashboard' : 'student_dashboard')}
                  className="px-5 py-3 rounded-xl text-sm font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  {isAdmin ? t('nav.admin') : t('nav.dashboard')}
                </button>
              )}
            </div>
          </div>

          {/* Right Hero Photography */}
          <div className="lg:col-span-6">
            <div className="relative h-72 sm:h-96 lg:h-full min-h-[340px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-200 dark:bg-slate-800">
              <img
                src="/src/assets/images/hero_som_learning_1797249997100.jpg"
                alt="Learners studying inside a serene sunlit coastal study pavilion"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-transparent" />
              <div className="absolute bottom-5 start-5 end-5 text-white">
                <p className="text-xs font-medium text-sky-200">Global Open Curriculum</p>
                <p className="text-sm sm:text-base font-medium mt-0.5">
                  Accessible to every student regardless of country, language, or income.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* 4-Column Mission Pillars Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mt-14 pt-10 border-t border-slate-200 dark:border-slate-800">
          <div className="space-y-2">
            <BookOpen className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {t('mission.freeTitle')}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {t('mission.freeDesc')}
            </p>
          </div>
          <div className="space-y-2">
            <ClipboardCheck className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {language === 'so' ? 'Casharro & Imtixaanno Habaysan' : 'Structured Lessons & Quizzes'}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {language === 'so'
                ? 'Daawo casharro muuqaal ah, akhri qoraallo waxbarasho, oo ku tijaabi aqoontaada imtixaanno.'
                : 'Watch structured video lessons, download study notes, and test your knowledge with interactive quizzes.'}
            </p>
          </div>
          <div className="space-y-2">
            <MessageSquare className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {t('mission.globalTitle')}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {t('mission.globalDesc')}
            </p>
          </div>
          <div className="space-y-2">
            <Award className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              {t('mission.certTitle')}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {t('mission.certDesc')}
            </p>
          </div>
        </div>
      </section>

      {/* Educational Categories Discovery */}
      <section className="bg-white dark:bg-slate-900/50 border-y border-slate-200 dark:border-slate-800 py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
                {t('subjects.title')}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                {t('subjects.subtitle')}
              </p>
            </div>
            <button
              onClick={() => setSelectedSubject('ALL')}
              className="text-sm font-medium text-sky-600 dark:text-sky-400 hover:underline self-start sm:self-auto"
            >
              {t('courses.allSubjects')}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
            {subjectNames.map((subject) => {
              const count = courses.filter((c) => c.category === subject).length;
              const active = selectedSubject === subject;
              return (
                <button
                  key={subject}
                  onClick={() => {
                    setSelectedSubject(active ? 'ALL' : subject);
                    document.getElementById('course-discovery')?.scrollIntoView({ behavior: 'smooth' });
                  }}
                  className={`p-4 rounded-xl border text-start transition-colors ${
                    active
                      ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-500 text-sky-900 dark:text-sky-100'
                      : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-900 dark:text-slate-100'
                  }`}
                >
                  <div className="text-sm font-semibold truncate">{subject}</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
                    {count} {count === 1 ? 'course' : 'courses'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Course Discovery Section */}
      <section id="course-discovery" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
              {t('courses.title')}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              {selectedSubject === 'ALL'
                ? t('courses.subtitle')
                : `${selectedSubject} · ${filteredCourses.length} available`}
            </p>
          </div>

          {courses.length > 0 && (
            <button
              onClick={() => setView('courses')}
              className="text-sm font-medium text-sky-600 dark:text-sky-400 hover:underline"
            >
              View Full Catalog
            </button>
          )}
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-72 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse"
              />
            ))}
          </div>
        ) : filteredCourses.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 sm:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-5">
              <div className="aspect-[4/3] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800">
                <img
                  src="/src/assets/images/empty_courses_illustration_1797249997689.jpg"
                  alt="Clean blank curriculum notebook awaiting the first published courses"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
            <div className="lg:col-span-7 space-y-4">
              <h3 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                {courses.length === 0 ? t('courses.emptyTitle') : 'No matching courses found'}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                {courses.length === 0
                  ? t('courses.emptyDesc')
                  : 'Try clearing your search or selecting another subject category.'}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                {isAdmin ? (
                  <button
                    onClick={() => setView('admin_dashboard')}
                    style={{ backgroundColor: siteSettings.accentColor || '#0284c7' }}
                    className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white hover:opacity-90 transition-opacity"
                  >
                    {t('courses.createFirst')}
                  </button>
                ) : !profile ? (
                  <button
                    onClick={() => setView('auth')}
                    style={{ backgroundColor: siteSettings.accentColor || '#0284c7' }}
                    className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white hover:opacity-90 transition-opacity"
                  >
                    {t('auth.googleBtn')}
                  </button>
                ) : null}
                {selectedSubject !== 'ALL' && (
                  <button
                    onClick={() => {
                      setSelectedSubject('ALL');
                      setSearchTerm('');
                    }}
                    className="px-4 py-2.5 rounded-xl text-sm font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    Reset Filters
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredCourses.map((course) => (
              <article
                key={course.id}
                onClick={() => setView('course_viewer', { courseId: course.id })}
                className="group cursor-pointer bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden hover:border-sky-400 dark:hover:border-sky-600 transition-colors flex flex-col"
              >
                <div className="aspect-[16/9] bg-slate-100 dark:bg-slate-800 overflow-hidden relative">
                  {course.thumbnailUrl ? (
                    <img
                      src={course.thumbnailUrl}
                      alt={course.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-900 text-slate-400">
                      <BookOpen className="w-10 h-10" />
                    </div>
                  )}
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span>{course.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{course.difficulty}</span>
                      <span aria-hidden="true">·</span>
                      <span>{course.language}</span>
                    </div>
                    <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors line-clamp-2">
                      {course.title}
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                      {course.description}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>{course.instructorName}</span>
                    <span className="font-mono tabular-nums font-medium text-emerald-700 dark:text-emerald-400">
                      {t('courses.freeLabel')} · {course.totalLessons} {t('courses.lessons')}
                    </span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
