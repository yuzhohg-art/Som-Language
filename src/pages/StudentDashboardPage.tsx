import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  Bell,
  Bookmark,
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  Download,
  Flame,
  LayoutDashboard,
  Play,
  Settings,
  Target,
  Trophy,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import {
  ALL_LANGUAGES,
  Certificate,
  Course,
  Enrollment,
  ExamSubmission,
  LeaderboardEntry,
  STANDARD_SUBJECTS,
  StudentLearningProfile,
} from '../types';
import {
  BADGE_CATALOG,
  fetchLeaderboard,
  fetchPublishedCourses,
  fetchStudentCertificates,
  fetchStudentEnrollments,
  fetchStudentExamSubmissions,
  updateOwnUserProfile,
} from '../lib/db';
import { downloadCertificatePdf } from '../lib/certificatePdf';
import { formatFriendlyError } from '../lib/errors';

type StudentTab =
  | 'overview'
  | 'courses'
  | 'exams'
  | 'certificates'
  | 'leaderboard'
  | 'notifications'
  | 'settings';

export function StudentDashboardPage() {
  const {
    profile,
    setProfileState,
    siteSettings,
    categories,
    notifications,
    unreadCount,
    markNotifRead,
    language,
    setLanguage,
    theme,
    setTheme,
    setView,
  } = useApp();

  const [tab, setTab] = useState<StudentTab>('overview');
  const [courses, setCourses] = useState<Course[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [submissions, setSubmissions] = useState<ExamSubmission[]>([]);
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  // Settings & Learning Preferences form
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [bioInput, setBioInput] = useState('');
  const [dailyGoalInput, setDailyGoalInput] = useState(30);
  const [preferredNameInput, setPreferredNameInput] = useState('');
  const [joinReasonInput, setJoinReasonInput] = useState('');
  const [learningFocusInput, setLearningFocusInput] = useState('');
  const [learningLevelInput, setLearningLevelInput] = useState('');
  const [goalsInput, setGoalsInput] = useState('');
  const [interestsInput, setInterestsInput] = useState<string[]>([]);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSavedMsg, setProfileSavedMsg] = useState('');
  const [profileErrorMsg, setProfileErrorMsg] = useState('');

  useEffect(() => {
    if (!profile) return;
    setDisplayNameInput(profile.displayName);
    setBioInput(profile.bio || '');
    setDailyGoalInput(profile.dailyGoalMinutes || 30);
    setPreferredNameInput(profile.learningProfile?.preferredName || profile.displayName || '');
    setJoinReasonInput(profile.learningProfile?.joinReason || '');
    setLearningFocusInput(profile.learningProfile?.learningFocus || '');
    setLearningLevelInput(profile.learningProfile?.learningLevel || '');
    setGoalsInput(profile.learningProfile?.goals || '');
    setInterestsInput(profile.learningProfile?.interests || []);

    setLoading(true);
    Promise.all([
      fetchPublishedCourses().catch(() => []),
      fetchStudentEnrollments(profile.uid).catch(() => []),
      fetchStudentExamSubmissions(profile.uid).catch(() => []),
      fetchStudentCertificates(profile.uid).catch(() => []),
      fetchLeaderboard().catch(() => []),
    ])
      .then(([courseList, enrList, subList, certList, lbList]) => {
        setCourses(courseList);
        setEnrollments(enrList);
        setSubmissions(subList);
        setCertificates(certList);
        setLeaderboard(lbList);
      })
      .finally(() => setLoading(false));
  }, [profile]);

  const subjectChoices = useMemo(() => {
    const merged = new Set<string>(STANDARD_SUBJECTS);
    categories.forEach((c) => {
      if (c.name) merged.add(c.name);
    });
    interestsInput.forEach((i) => {
      if (i) merged.add(i);
    });
    return Array.from(merged);
  }, [categories, interestsInput]);

  const recommendedCourses = useMemo(() => {
    if (!profile || courses.length === 0) return [];
    const enrolledIds = new Set(enrollments.map((e) => e.courseId));
    const lp = profile.learningProfile;
    const interests = (lp?.interests || []).map((s) => s.toLowerCase());
    const focusTerms = (lp?.learningFocus || '')
      .toLowerCase()
      .split(/[\s,;]+/)
      .filter((w) => w.length > 2);
    const levelPref = (lp?.learningLevel || '').toLowerCase();
    const prefLangObj = ALL_LANGUAGES.find((l) => l.code === (profile.preferredLanguage || language));
    const prefLangNames = prefLangObj
      ? [prefLangObj.code.toLowerCase(), prefLangObj.name.toLowerCase(), prefLangObj.nativeName.toLowerCase()]
      : [];

    const scored = courses
      .filter((c) => !enrolledIds.has(c.id))
      .map((course) => {
        let score = 0;
        const haystack = `${course.title} ${course.category} ${course.description}`.toLowerCase();
        for (const interest of interests) {
          if (course.category.toLowerCase().includes(interest) || haystack.includes(interest)) {
            score += 4;
          }
        }
        for (const term of focusTerms) {
          if (haystack.includes(term)) {
            score += 2;
          }
        }
        if (levelPref && course.difficulty.toLowerCase() === levelPref) {
          score += 2;
        }
        if (prefLangNames.some((n) => course.language.toLowerCase().includes(n))) {
          score += 2;
        }
        return { course, score };
      })
      .sort((a, b) => b.score - a.score);

    const matched = scored.filter((item) => item.score > 0).map((item) => item.course);
    return (matched.length > 0 ? matched : scored.map((item) => item.course)).slice(0, 4);
  }, [courses, enrollments, language, profile]);

  if (!profile) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Student Dashboard
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Sign in with your Google account to track your courses, progress, exams, and free certificates.
        </p>
        <button
          onClick={() => setView('auth')}
          className="px-5 py-2.5 rounded-xl bg-sky-600 text-white text-sm font-semibold"
        >
          Sign In with Google
        </button>
      </div>
    );
  }

  const courseMap = new Map(courses.map((c) => [c.id, c]));
  const totalCompletedLessons = enrollments.reduce(
    (sum, e) => sum + (e.completedLessonIds?.length || 0),
    0
  );
  const savedCourses = courses.filter((c) => profile.savedCourseIds?.includes(c.id));

  const toggleInterest = (subject: string) => {
    setInterestsInput((prev) =>
      prev.includes(subject) ? prev.filter((item) => item !== subject) : [...prev, subject]
    );
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileSavedMsg('');
    setProfileErrorMsg('');
    try {
      const updatedLearningProfile: StudentLearningProfile = {
        preferredName: preferredNameInput.trim() || displayNameInput.trim(),
        joinReason: joinReasonInput.trim(),
        learningFocus: learningFocusInput.trim(),
        interests: interestsInput,
        learningLevel: learningLevelInput.trim(),
        goals: goalsInput.trim(),
        aiSummary: profile.learningProfile?.aiSummary || '',
        completedAt: profile.learningProfile?.completedAt || new Date().toISOString(),
      };
      await updateOwnUserProfile(profile.uid, {
        displayName: displayNameInput,
        bio: bioInput,
        dailyGoalMinutes: dailyGoalInput,
        onboardingCompleted: true,
        learningProfile: updatedLearningProfile,
      });
      setProfileState({
        ...profile,
        displayName: displayNameInput,
        bio: bioInput,
        dailyGoalMinutes: dailyGoalInput,
        onboardingCompleted: true,
        learningProfile: updatedLearningProfile,
      });
      setProfileSavedMsg('Profile and learning preferences saved.');
    } catch (err: unknown) {
      setProfileErrorMsg(formatFriendlyError(err, 'Could not save preferences. Please try again.'));
    } finally {
      setSavingProfile(false);
    }
  };

  const navItems: { id: StudentTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'courses', label: 'My & Saved Courses', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'exams', label: 'Exam Results', icon: <ClipboardCheck className="w-4 h-4" /> },
    { id: 'certificates', label: 'Certificates', icon: <Award className="w-4 h-4" /> },
    ...(siteSettings.features.gamificationEnabled
      ? [{ id: 'leaderboard' as StudentTab, label: 'Leaderboard', icon: <Trophy className="w-4 h-4" /> }]
      : []),
    {
      id: 'notifications',
      label: 'Notifications',
      icon: <Bell className="w-4 h-4" />,
      badge: unreadCount,
    },
    { id: 'settings', label: 'Profile Settings', icon: <Settings className="w-4 h-4" /> },
  ];

  const activeLanguages = ALL_LANGUAGES.filter((l) =>
    siteSettings.supportedLanguages.includes(l.code)
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Sidebar */}
        <aside className="lg:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-5">
          <div className="flex items-center gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            {profile.photoURL ? (
              <img
                src={profile.photoURL}
                alt={profile.displayName}
                referrerPolicy="no-referrer"
                className="w-11 h-11 rounded-full object-cover"
              />
            ) : (
              <div className="w-11 h-11 rounded-full bg-sky-100 dark:bg-sky-900 flex items-center justify-center font-bold text-sky-700 dark:text-sky-200">
                {profile.displayName.charAt(0)}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                {profile.displayName}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                Level {profile.level} · {profile.points} pts
              </p>
            </div>
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`w-full px-3 py-2.5 rounded-xl text-sm font-medium flex items-center justify-between transition-colors ${
                  tab === item.id
                    ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  {item.icon}
                  <span>{item.label}</span>
                </span>
                {item.badge && item.badge > 0 ? (
                  <span className="text-xs font-mono tabular-nums font-semibold text-sky-600 dark:text-sky-400">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            ))}
          </nav>
        </aside>

        {/* Main Workspace */}
        <main className="lg:col-span-9 space-y-6">
          {loading ? (
            <div className="h-64 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl animate-pulse" />
          ) : tab === 'overview' ? (
            <div className="space-y-6">
              {/* Personalized Learning Welcome Card */}
              <section className="relative overflow-hidden bg-gradient-to-br from-sky-600 via-sky-700 to-indigo-700 text-white rounded-2xl p-6 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-2 max-w-2xl">
                    <p className="text-xs font-semibold uppercase tracking-wider text-sky-100 flex items-center gap-1.5">
                      <Target className="w-3.5 h-3.5" />
                      <span>Personalized Learning Space</span>
                    </p>
                    <h1 className="font-display text-2xl font-bold">
                      Welcome, {profile.learningProfile?.preferredName || profile.displayName}!
                    </h1>
                    {profile.learningProfile?.aiSummary ? (
                      <p className="text-sm text-sky-50/95 leading-relaxed">
                        {profile.learningProfile.aiSummary}
                      </p>
                    ) : profile.learningProfile?.learningFocus || profile.learningProfile?.goals ? (
                      <p className="text-sm text-sky-50/95 leading-relaxed">
                        {profile.learningProfile.learningFocus
                          ? `Focused on ${profile.learningProfile.learningFocus}. `
                          : ''}
                        {profile.learningProfile.goals || ''}
                      </p>
                    ) : (
                      <p className="text-sm text-sky-50/90">
                        Track your lessons, earn verified certificates, and ask your AI Tutor anything anytime.
                      </p>
                    )}

                    {(profile.learningProfile?.interests?.length || profile.learningProfile?.learningLevel) && (
                      <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-sky-100">
                        {profile.learningProfile?.learningLevel && (
                          <span className="px-2.5 py-1 rounded-lg bg-white/15 font-medium capitalize">
                            Level: {profile.learningProfile.learningLevel}
                          </span>
                        )}
                        {profile.learningProfile?.interests?.slice(0, 5).map((interest) => (
                          <span
                            key={interest}
                            className="px-2.5 py-1 rounded-lg bg-white/15 font-medium"
                          >
                            {interest}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setTab('settings')}
                    className="self-start sm:self-center px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold text-white transition-colors shrink-0"
                  >
                    Edit Learning Goals
                  </button>
                </div>
              </section>

              {/* Real Learning KPIs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Enrolled Courses</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                    {enrollments.length}
                  </p>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Completed Lessons</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                    {totalCompletedLessons}
                  </p>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <Flame className="w-3.5 h-3.5 text-amber-500" />
                    <span>Daily Streak</span>
                  </p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                    {profile.streak} days
                  </p>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Certificates</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
                    {certificates.length}
                  </p>
                </div>
              </div>

              {/* Recommended Courses Based on Onboarding Preferences */}
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Compass className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                    <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                      Recommended for Your Goals
                    </h2>
                  </div>
                  <button
                    onClick={() => setView('courses')}
                    className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                  >
                    All Courses
                  </button>
                </div>

                {recommendedCourses.length === 0 ? (
                  <div className="py-6 text-center space-y-3 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl px-4">
                    <p className="text-sm text-slate-600 dark:text-slate-400">
                      {courses.length === 0
                        ? 'No courses have been published to the catalog yet. When courses matching your interests are added, they will appear right here.'
                        : 'You are enrolled in all matching published courses! Explore the full catalog to review any subject.'}
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {recommendedCourses.map((course) => (
                      <div
                        key={course.id}
                        onClick={() => setView('course_viewer', { courseId: course.id })}
                        className="cursor-pointer group p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-sky-500 transition-colors flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-1.5">
                          <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                            {course.category} · {course.difficulty} · {course.language}
                          </p>
                          <h3 className="font-semibold text-slate-900 dark:text-white group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors">
                            {course.title}
                          </h3>
                          <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                            {course.description}
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 dark:text-sky-400">
                          <span>Start Learning</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Continue Learning */}
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    Continue Learning
                  </h2>
                  <button
                    onClick={() => setView('courses')}
                    className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                  >
                    Browse Catalog
                  </button>
                </div>

                {enrollments.length === 0 ? (
                  <div className="py-8 text-center space-y-3">
                    <p className="text-sm text-slate-600 dark:text-slate-400">
                      You have not enrolled in any courses yet.
                    </p>
                    <button
                      onClick={() => setView('courses')}
                      style={{ backgroundColor: siteSettings.accentColor || '#0284c7' }}
                      className="px-4 py-2 rounded-xl text-xs font-semibold text-white"
                    >
                      Explore Available Courses
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {enrollments.map((enr) => {
                      const c = courseMap.get(enr.courseId);
                      if (!c) return null;
                      return (
                        <div
                          key={enr.id}
                          className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                        >
                          <div className="space-y-1 min-w-0 flex-1">
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {c.category} · {enr.completedLessonIds.length}/{c.totalLessons} lessons
                            </p>
                            <h3 className="font-semibold text-slate-900 dark:text-white truncate">
                              {c.title}
                            </h3>
                            <div className="w-full max-w-sm h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-sky-600"
                                style={{ width: `${enr.progressPercent}%` }}
                              />
                            </div>
                          </div>

                          <button
                            onClick={() => setView('course_viewer', { courseId: c.id })}
                            className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold flex items-center gap-1.5 shrink-0"
                          >
                            <Play className="w-3.5 h-3.5" />
                            <span>{enr.completed ? 'Review' : 'Resume'}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Achievement Badges & Daily Goal */}
              {siteSettings.features.gamificationEnabled && (
                <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                      Earned Badges & Goals
                    </h2>
                    <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                      Daily Goal: {profile.dailyGoalMinutes} min/day
                    </span>
                  </div>

                  {profile.badges.length === 0 ? (
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      Complete lessons, pass exams, and participate in the community to earn real achievement badges.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {profile.badges.map((badgeId) => {
                        const info = BADGE_CATALOG[badgeId] || {
                          label: badgeId,
                          description: 'Earned milestone',
                        };
                        return (
                          <div
                            key={badgeId}
                            className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-start gap-3"
                          >
                            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                            <div>
                              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                                {info.label}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                {info.description}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}
            </div>
          ) : tab === 'courses' ? (
            <div className="space-y-6">
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  My Enrolled Courses ({enrollments.length})
                </h2>
                {enrollments.length === 0 ? (
                  <p className="text-sm text-slate-500">No enrolled courses yet.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {enrollments.map((enr) => {
                      const c = courseMap.get(enr.courseId);
                      if (!c) return null;
                      return (
                        <div
                          key={enr.id}
                          onClick={() => setView('course_viewer', { courseId: c.id })}
                          className="cursor-pointer p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-sky-500 space-y-2"
                        >
                          <p className="text-xs text-slate-500">{c.category} · {enr.progressPercent}%</p>
                          <h3 className="font-semibold text-slate-900 dark:text-white">{c.title}</h3>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Bookmark className="w-5 h-5 text-sky-600" />
                  <span>Saved Courses ({savedCourses.length})</span>
                </h2>
                {savedCourses.length === 0 ? (
                  <p className="text-sm text-slate-500">No saved courses yet.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {savedCourses.map((c) => (
                      <div
                        key={c.id}
                        onClick={() => setView('course_viewer', { courseId: c.id })}
                        className="cursor-pointer p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-sky-500 space-y-1"
                      >
                        <p className="text-xs text-slate-500">{c.category} · {c.language}</p>
                        <h3 className="font-semibold text-slate-900 dark:text-white">{c.title}</h3>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          ) : tab === 'exams' ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                Exam & Quiz Results
              </h2>
              {submissions.length === 0 ? (
                <p className="text-sm text-slate-500">No exam submissions yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="py-3 pe-4">Course</th>
                        <th className="py-3 px-4">Attempt</th>
                        <th className="py-3 px-4">Score</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 ps-4">Feedback</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {submissions.map((sub) => (
                        <tr key={sub.id}>
                          <td className="py-3 pe-4 font-medium text-slate-900 dark:text-white">
                            {courseMap.get(sub.courseId)?.title || sub.courseId}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums">#{sub.attemptNumber}</td>
                          <td className="py-3 px-4 font-mono tabular-nums font-semibold">
                            {sub.scorePercent}%
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`text-xs font-semibold ${
                                sub.status === 'pending_review'
                                  ? 'text-amber-600'
                                  : sub.passed
                                    ? 'text-emerald-600'
                                    : 'text-rose-600'
                              }`}
                            >
                              {sub.status === 'pending_review'
                                ? 'Pending Review'
                                : sub.passed
                                  ? 'Passed'
                                  : 'Not Passed'}
                            </span>
                          </td>
                          <td className="py-3 ps-4 text-xs text-slate-500">
                            {sub.adminFeedback || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : tab === 'certificates' ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                Earned Certificates (Free PDF)
              </h2>
              {certificates.length === 0 ? (
                <p className="text-sm text-slate-500">
                  Complete all lessons and pass required course exams to earn free verified certificates.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {certificates.map((cert) => (
                    <div
                      key={cert.id}
                      className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-mono text-sky-600 dark:text-sky-400">
                            {cert.certificateId}
                          </p>
                          <h3 className="font-semibold text-slate-900 dark:text-white mt-0.5">
                            {cert.courseTitle}
                          </h3>
                          <p className="text-xs text-slate-500 mt-1">
                            Completed: {cert.completionDate}
                          </p>
                        </div>
                        <Award className="w-6 h-6 text-amber-500 shrink-0" />
                      </div>
                      <div className="flex items-center gap-2 pt-2">
                        <button
                          onClick={() => downloadCertificatePdf(cert, siteSettings.siteName)}
                          className="flex-1 py-2 px-3 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold flex items-center justify-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download PDF</span>
                        </button>
                        <button
                          onClick={() => setView('verify', { verifyId: cert.certificateId })}
                          className="py-2 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
                        >
                          Verify
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : tab === 'leaderboard' ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                Global Student Leaderboard
              </h2>
              {leaderboard.length === 0 ? (
                <p className="text-sm text-slate-500">
                  No student points recorded yet. Complete a lesson to appear on the real leaderboard.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {leaderboard.map((entry, idx) => (
                    <div key={entry.uid} className="py-3 flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-6 text-xs font-mono tabular-nums font-bold text-slate-500">
                          #{idx + 1}
                        </span>
                        <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {entry.displayName}
                        </span>
                      </div>
                      <div className="flex items-center gap-4 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        <span>Lvl {entry.level}</span>
                        <span>{entry.streak}d streak</span>
                        <span className="font-bold text-sky-600 dark:text-sky-400">
                          {entry.points} pts
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : tab === 'notifications' ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                Notifications & Announcements
              </h2>
              {notifications.length === 0 ? (
                <p className="text-sm text-slate-500">No notifications yet.</p>
              ) : (
                <div className="space-y-3">
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`p-4 rounded-xl border ${
                        n.read
                          ? 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40'
                          : 'border-sky-300 dark:border-sky-800 bg-sky-50/60 dark:bg-sky-950/30'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <p className="text-xs font-medium text-sky-600 dark:text-sky-400 capitalize">
                            {n.type}
                          </p>
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                            {n.title}
                          </h3>
                          <p className="text-xs text-slate-600 dark:text-slate-300">{n.message}</p>
                        </div>
                        {!n.read && n.targetUserId !== 'ALL' && (
                          <button
                            onClick={() => markNotifRead(n.id)}
                            className="text-xs font-medium text-sky-600 hover:underline shrink-0"
                          >
                            Mark read
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            /* Settings */
            <form
              onSubmit={handleSaveProfile}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5"
            >
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                Profile & Learning Preferences
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Full Name (used on certificates)
                  </label>
                  <input
                    required
                    type="text"
                    value={displayNameInput}
                    onChange={(e) => setDisplayNameInput(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Preferred Name / Nickname
                  </label>
                  <input
                    type="text"
                    value={preferredNameInput}
                    onChange={(e) => setPreferredNameInput(e.target.value)}
                    placeholder="What should your AI guide call you?"
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Preferred Language
                  </label>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
                  >
                    {activeLanguages.map((lang) => (
                      <option key={lang.code} value={lang.code}>
                        {lang.nativeName} ({lang.name})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Current Learning Level
                  </label>
                  <select
                    value={learningLevelInput}
                    onChange={(e) => setLearningLevelInput(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
                  >
                    <option value="">Not specified</option>
                    <option value="beginner">Beginner</option>
                    <option value="intermediate">Intermediate</option>
                    <option value="advanced">Advanced</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Daily Learning Goal (minutes)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={600}
                    value={dailyGoalInput}
                    onChange={(e) => setDailyGoalInput(Number(e.target.value))}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Theme Mode
                  </label>
                  <select
                    value={theme}
                    onChange={(e) => setTheme(e.target.value as 'light' | 'dark')}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
                  >
                    <option value="light">Light Mode</option>
                    <option value="dark">Dark Mode</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Main Reason for Joining
                  </label>
                  <input
                    type="text"
                    value={joinReasonInput}
                    onChange={(e) => setJoinReasonInput(e.target.value)}
                    placeholder="e.g., Career growth, university study, curiosity..."
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    What Would You Like to Learn?
                  </label>
                  <input
                    type="text"
                    value={learningFocusInput}
                    onChange={(e) => setLearningFocusInput(e.target.value)}
                    placeholder="e.g., English, Web Development, Mathematics..."
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
                  Subjects of Interest
                </label>
                <div className="flex flex-wrap gap-2">
                  {subjectChoices.map((subject) => {
                    const active = interestsInput.includes(subject);
                    return (
                      <button
                        key={subject}
                        type="button"
                        onClick={() => toggleInterest(subject)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors inline-flex items-center gap-1.5 ${
                          active
                            ? 'bg-sky-600 text-white border-sky-600'
                            : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-sky-400'
                        }`}
                      >
                        {active && <Check className="w-3 h-3" />}
                        <span>{subject}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Future Learning Goals
                </label>
                <textarea
                  rows={2}
                  value={goalsInput}
                  onChange={(e) => setGoalsInput(e.target.value)}
                  placeholder="Share what you hope to achieve..."
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Learning Bio
                </label>
                <textarea
                  rows={2}
                  value={bioInput}
                  onChange={(e) => setBioInput(e.target.value)}
                  placeholder="Tell fellow learners about yourself..."
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              {profileSavedMsg && (
                <p className="text-xs font-medium text-emerald-600">{profileSavedMsg}</p>
              )}
              {profileErrorMsg && (
                <p className="text-xs font-medium text-rose-600">{profileErrorMsg}</p>
              )}

              <button
                type="submit"
                disabled={savingProfile}
                style={{ backgroundColor: siteSettings.accentColor || '#0284c7' }}
                className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {savingProfile ? 'Saving...' : 'Save Preferences'}
              </button>
            </form>
          )}
        </main>
      </div>
    </div>
  );
}
