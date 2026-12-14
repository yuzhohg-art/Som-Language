import { useEffect, useState } from 'react';
import { Bookmark, BookOpen, Search } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { Course, STANDARD_SUBJECTS } from '../types';
import { fetchPublishedCourses, updateOwnUserProfile } from '../lib/db';

export function CoursesCatalogPage() {
  const { profile, setProfileState, isAdmin, categories, siteSettings, setView, t } = useApp();
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('ALL');
  const [difficulty, setDifficulty] = useState('ALL');
  const [courseLang, setCourseLang] = useState('ALL');

  useEffect(() => {
    fetchPublishedCourses()
      .then(setCourses)
      .catch(() => setCourses([]))
      .finally(() => setLoading(false));
  }, []);

  const subjectList =
    categories.length > 0 ? categories.map((c) => c.name) : [...STANDARD_SUBJECTS];

  const uniqueLanguages = Array.from(new Set(courses.map((c) => c.language))).filter(Boolean);

  const filtered = courses.filter((c) => {
    if (category !== 'ALL' && c.category !== category) return false;
    if (difficulty !== 'ALL' && c.difficulty !== difficulty) return false;
    if (courseLang !== 'ALL' && c.language !== courseLang) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.title.toLowerCase().includes(q) ||
      c.description.toLowerCase().includes(q) ||
      c.instructorName.toLowerCase().includes(q)
    );
  });

  const toggleSave = async (e: React.MouseEvent, courseId: string) => {
    e.stopPropagation();
    if (!profile) {
      setView('auth');
      return;
    }
    const saved = new Set(profile.savedCourseIds || []);
    if (saved.has(courseId)) saved.delete(courseId);
    else saved.add(courseId);
    const nextSaved = Array.from(saved);
    setProfileState({ ...profile, savedCourseIds: nextSaved });
    await updateOwnUserProfile(profile.uid, { savedCourseIds: nextSaved }).catch(() => {});
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-6">
        <div>
          <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
            {t('courses.title')}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {t('courses.subtitle')}
          </p>
        </div>
        <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
          {filtered.length} {filtered.length === 1 ? 'course' : 'courses'} · 100% Free
        </p>
      </div>

      {/* Filter Toolbar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('hero.searchPlaceholder')}
            className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl ps-10 pe-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
        >
          <option value="ALL">{t('courses.allSubjects')}</option>
          {subjectList.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <select
          value={difficulty}
          onChange={(e) => setDifficulty(e.target.value)}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
        >
          <option value="ALL">{t('courses.allLevels')}</option>
          <option value="beginner">Beginner</option>
          <option value="intermediate">Intermediate</option>
          <option value="advanced">Advanced</option>
        </select>

        <select
          value={courseLang}
          onChange={(e) => setCourseLang(e.target.value)}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
        >
          <option value="ALL">All Teaching Languages</option>
          {uniqueLanguages.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-72 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse"
            />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center max-w-2xl mx-auto space-y-4">
          <img
            src="/src/assets/images/empty_courses_illustration_1797249997689.jpg"
            alt="Empty course catalog"
            referrerPolicy="no-referrer"
            className="w-56 h-40 object-cover rounded-xl mx-auto border border-slate-200 dark:border-slate-800"
          />
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            {courses.length === 0 ? t('courses.emptyTitle') : 'No courses match your filters'}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {courses.length === 0
              ? t('courses.emptyDesc')
              : 'Adjust your search or category filter to view available courses.'}
          </p>
          {isAdmin && courses.length === 0 && (
            <button
              onClick={() => setView('admin_dashboard')}
              style={{ backgroundColor: siteSettings.accentColor || '#0284c7' }}
              className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white"
            >
              {t('courses.createFirst')}
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((course) => {
            const isSaved = profile?.savedCourseIds?.includes(course.id);
            return (
              <article
                key={course.id}
                onClick={() => setView('course_viewer', { courseId: course.id })}
                className="group cursor-pointer bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden hover:border-sky-500 transition-colors flex flex-col"
              >
                <div className="aspect-[16/9] bg-slate-100 dark:bg-slate-800 relative overflow-hidden">
                  {course.thumbnailUrl ? (
                    <img
                      src={course.thumbnailUrl}
                      alt={course.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-400">
                      <BookOpen className="w-10 h-10" />
                    </div>
                  )}
                  <button
                    onClick={(e) => toggleSave(e, course.id)}
                    aria-label={isSaved ? 'Remove from saved courses' : 'Save course'}
                    className={`absolute top-3 end-3 p-2 rounded-lg border transition-colors ${
                      isSaved
                        ? 'bg-sky-600 border-sky-600 text-white'
                        : 'bg-white/90 dark:bg-slate-900/90 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <Bookmark className="w-4 h-4" />
                  </button>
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
                    <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors">
                      {course.title}
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300 line-clamp-2">
                      {course.description}
                    </p>
                  </div>
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>{course.instructorName}</span>
                    <span className="font-mono tabular-nums font-medium text-emerald-700 dark:text-emerald-400">
                      {course.totalLessons} {t('courses.lessons')} · Free
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
