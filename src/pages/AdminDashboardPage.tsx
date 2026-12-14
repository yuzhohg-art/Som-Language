import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  BarChart3,
  Bell,
  BookOpen,
  ClipboardCheck,
  Film,
  FolderKanban,
  Image as ImageIcon,
  LayoutDashboard,
  Library,
  Plus,
  Settings,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Youtube,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import {
  AiTutorLog,
  ALL_LANGUAGES,
  AnalyticsEvent,
  Certificate,
  Course,
  Enrollment,
  Exam,
  ExamQuestion,
  ExamSubmission,
  Lesson,
  NotificationItem,
  PosterAsset,
  QuestionType,
  SiteSettings,
  STANDARD_SUBJECTS,
  UploadedVideo,
  UserProfile,
} from '../types';
import {
  adminGradeSubmission,
  adminUpdateUser,
  createCategory,
  createExam,
  createNotification,
  deleteCategory,
  deleteExam,
  fetchAiTutorLogs,
  fetchAllCertificatesAdmin,
  fetchAllCoursesAdmin,
  fetchAllEnrollmentsAdmin,
  fetchAllExamSubmissionsAdmin,
  fetchAllExamsAdmin,
  fetchAllLessonsForAdmin,
  fetchAllNotificationsAdmin,
  fetchAllUsers,
  fetchAnalyticsEventsAdmin,
  fetchPostersAdmin,
  fetchUploadedVideosAdmin,
  issueCertificateIfEligible,
  saveSiteSettings,
  toggleCertificateRevoked,
} from '../lib/db';
import { AdminCourseStudio } from '../components/admin/AdminCourseStudio';
import { AdminVideoLibrary } from '../components/admin/AdminVideoLibrary';
import { AdminAnalyticsPanel } from '../components/admin/AdminAnalyticsPanel';
import { AdminPosterManager } from '../components/admin/AdminPosterManager';
import { AdminYouTubeManager } from '../components/admin/AdminYouTubeManager';
import { AdminContentLibrary } from '../components/admin/AdminContentLibrary';

type AdminTab =
  | 'overview'
  | 'courses'
  | 'posters'
  | 'youtube_videos'
  | 'videos'
  | 'content_library'
  | 'categories'
  | 'exams'
  | 'students'
  | 'certificates'
  | 'announcements'
  | 'ai_monitor'
  | 'analytics'
  | 'settings';

export function AdminDashboardPage() {
  const {
    isAdmin,
    siteSettings,
    categories,
    refreshSiteSettings,
    refreshCategories,
    getIdToken,
    setView,
  } = useApp();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);

  const [courses, setCourses] = useState<Course[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [posters, setPosters] = useState<PosterAsset[]>([]);
  const [videos, setVideos] = useState<UploadedVideo[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [submissions, setSubmissions] = useState<ExamSubmission[]>([]);
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [announcements, setAnnouncements] = useState<NotificationItem[]>([]);
  const [aiLogs, setAiLogs] = useState<AiTutorLog[]>([]);
  const [analyticsEvents, setAnalyticsEvents] = useState<AnalyticsEvent[]>([]);

  // Category Form
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');

  // Exam Builder State
  const [examCourseId, setExamCourseId] = useState('');
  const [examTitle, setExamTitle] = useState('');
  const [examType, setExamType] = useState<'quiz' | 'final'>('quiz');
  const [passingScore, setPassingScore] = useState(70);
  const [allowRetake, setAllowRetake] = useState(true);
  const [maxAttempts, setMaxAttempts] = useState(3);
  const [timeLimitMinutes, setTimeLimitMinutes] = useState(30);
  const [questions, setQuestions] = useState<ExamQuestion[]>([]);
  const [qType, setQType] = useState<QuestionType>('mcq');
  const [qPrompt, setQPrompt] = useState('');
  const [qOptionsText, setQOptionsText] = useState('Option A\nOption B\nOption C\nOption D');
  const [qCorrect, setQCorrect] = useState('Option A');
  const [qPoints, setQPoints] = useState(10);

  // Grading modal inline
  const [gradeInputs, setGradeInputs] = useState<
    Record<string, { score: number; passed: boolean; feedback: string }>
  >({});

  // Announcement Form
  const [annTitle, setAnnTitle] = useState('');
  const [annMsg, setAnnMsg] = useState('');

  // Manual Certificate Issue
  const [manualCertUserId, setManualCertUserId] = useState('');
  const [manualCertCourseId, setManualCertCourseId] = useState('');

  // Website Settings Form
  const [settingsDraft, setSettingsDraft] = useState<SiteSettings>(siteSettings);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState('');

  useEffect(() => {
    setSettingsDraft(siteSettings);
  }, [siteSettings]);

  const loadAllAdminData = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const [
        cList,
        pList,
        vList,
        uList,
        eList,
        exList,
        subList,
        certList,
        annList,
        logList,
        evList,
      ] = await Promise.all([
        fetchAllCoursesAdmin().catch(() => []),
        fetchPostersAdmin().catch(() => []),
        fetchUploadedVideosAdmin().catch(() => []),
        fetchAllUsers().catch(() => []),
        fetchAllEnrollmentsAdmin().catch(() => []),
        fetchAllExamsAdmin().catch(() => []),
        fetchAllExamSubmissionsAdmin().catch(() => []),
        fetchAllCertificatesAdmin().catch(() => []),
        fetchAllNotificationsAdmin().catch(() => []),
        fetchAiTutorLogs().catch(() => []),
        fetchAnalyticsEventsAdmin().catch(() => []),
      ]);
      const lList = await fetchAllLessonsForAdmin(cList).catch(() => []);
      setCourses(cList);
      setLessons(lList);
      setPosters(pList);
      setVideos(vList);
      setUsers(uList);
      setEnrollments(eList);
      setExams(exList);
      setSubmissions(subList);
      setCertificates(certList);
      setAnnouncements(annList);
      setAiLogs(logList);
      setAnalyticsEvents(evList);
      if (cList.length > 0 && !examCourseId) {
        setExamCourseId(cList[0].id);
      }
    } finally {
      setLoading(false);
    }
  }, [isAdmin, examCourseId]);

  useEffect(() => {
    loadAllAdminData();
  }, [loadAllAdminData]);

  if (!isAdmin) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <ShieldAlert className="w-10 h-10 text-rose-600 mx-auto" />
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Protected Administrator Area
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Only the designated Super Administrator account can access SOM LANGUAGE platform controls.
        </p>
        <button
          onClick={() => setView('home')}
          className="px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold"
        >
          Return Home
        </button>
      </div>
    );
  }

  const todayKey = new Date().toISOString().slice(0, 10);
  const newRegsToday = analyticsEvents.filter(
    (e) => e.eventType === 'registration' && e.dateKey === todayKey
  ).length;
  const activeUsersToday = users.filter((u) => u.lastActiveDate === todayKey).length;
  const completedEnrollments = enrollments.filter((e) => e.completed).length;
  const completionRate =
    enrollments.length > 0 ? Math.round((completedEnrollments / enrollments.length) * 100) : 0;

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    await createCategory({
      name: catName,
      description: catDesc,
      order: categories.length + 1,
    });
    setCatName('');
    setCatDesc('');
    await refreshCategories();
  };

  const handleInitStandardSubjects = async () => {
    const existingNames = new Set(categories.map((c) => c.name.toLowerCase()));
    let order = categories.length + 1;
    for (const subj of STANDARD_SUBJECTS) {
      if (!existingNames.has(subj.toLowerCase())) {
        await createCategory({ name: subj, order: order++ });
      }
    }
    await refreshCategories();
  };

  const handleAddQuestion = () => {
    if (!qPrompt.trim()) return;
    const options =
      qType === 'mcq'
        ? qOptionsText
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean)
        : qType === 'tf'
          ? ['True', 'False']
          : [];
    const nextQ: ExamQuestion = {
      id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: qType,
      prompt: qPrompt.trim(),
      options,
      correctAnswer: qType === 'written' ? '' : qCorrect.trim(),
      points: Math.max(1, qPoints),
    };
    setQuestions((prev) => [...prev, nextQ]);
    setQPrompt('');
  };

  const handleSaveExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!examCourseId || !examTitle.trim() || questions.length === 0) return;
    await createExam({
      courseId: examCourseId,
      title: examTitle,
      type: examType,
      passingScore,
      allowRetake,
      maxAttempts,
      timeLimitMinutes,
      published: true,
      questions,
    });
    setExamTitle('');
    setQuestions([]);
    await loadAllAdminData();
  };

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annMsg.trim()) return;
    await createNotification({
      targetUserId: 'ALL',
      type: 'announcement',
      title: annTitle,
      message: annMsg,
    });
    setAnnTitle('');
    setAnnMsg('');
    await loadAllAdminData();
  };

  const handleSaveWebsiteSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsMsg('');
    try {
      await saveSiteSettings(settingsDraft);
      await refreshSiteSettings();
      setSettingsMsg('Website settings saved and applied live.');
    } finally {
      setSavingSettings(false);
    }
  };

  const navItems: { id: AdminTab; label: string; icon: React.ReactNode }[] = [
    { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'courses', label: 'Course Management', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'posters', label: 'Poster Manager', icon: <ImageIcon className="w-4 h-4" /> },
    { id: 'youtube_videos', label: 'YouTube Video Manager', icon: <Youtube className="w-4 h-4" /> },
    { id: 'videos', label: 'Direct Video Upload', icon: <Film className="w-4 h-4" /> },
    { id: 'content_library', label: 'Content Library', icon: <Library className="w-4 h-4" /> },
    { id: 'categories', label: 'Categories', icon: <FolderKanban className="w-4 h-4" /> },
    { id: 'exams', label: 'Exams & Grading', icon: <ClipboardCheck className="w-4 h-4" /> },
    { id: 'students', label: 'Students', icon: <Users className="w-4 h-4" /> },
    { id: 'certificates', label: 'Certificates', icon: <Award className="w-4 h-4" /> },
    { id: 'announcements', label: 'Announcements', icon: <Bell className="w-4 h-4" /> },
    { id: 'ai_monitor', label: 'AI Tutor Monitor', icon: <Sparkles className="w-4 h-4" /> },
    { id: 'analytics', label: 'WEBSITE ANALYTICS', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'settings', label: 'Website Settings', icon: <Settings className="w-4 h-4" /> },
  ];

  const courseMap = new Map(courses.map((c) => [c.id, c]));

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Sidebar */}
        <aside className="lg:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-4">
          <div className="pb-3 border-b border-slate-100 dark:border-slate-800">
            <p className="text-xs font-semibold text-sky-600 dark:text-sky-400">Super Admin Studio</p>
            <h1 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {siteSettings.siteName}
            </h1>
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`w-full px-3 py-2.5 rounded-xl text-sm font-medium flex items-center gap-2.5 transition-colors ${
                  tab === item.id
                    ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {item.icon}
                <span className="truncate">{item.label}</span>
              </button>
            ))}
          </nav>
        </aside>

        {/* Main Admin Viewport */}
        <main className="lg:col-span-9 space-y-6">
          {loading ? (
            <div className="h-64 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl animate-pulse" />
          ) : tab === 'overview' ? (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <p className="text-xs text-slate-500">Total Students</p>
                  <p className="text-2xl font-bold font-mono tabular-nums mt-1">{users.length}</p>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <p className="text-xs text-slate-500">Active Today</p>
                  <p className="text-2xl font-bold font-mono tabular-nums mt-1">{activeUsersToday}</p>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <p className="text-xs text-slate-500">New Today</p>
                  <p className="text-2xl font-bold font-mono tabular-nums mt-1">{newRegsToday}</p>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <p className="text-xs text-slate-500">Total Courses</p>
                  <p className="text-2xl font-bold font-mono tabular-nums mt-1">{courses.length}</p>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <p className="text-xs text-slate-500">Completion Rate</p>
                  <p className="text-2xl font-bold font-mono tabular-nums mt-1">{completionRate}%</p>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
                  <p className="text-xs text-slate-500">Certificates</p>
                  <p className="text-2xl font-bold font-mono tabular-nums mt-1">{certificates.length}</p>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Recent Platform Activity
                </h2>
                {analyticsEvents.length === 0 ? (
                  <p className="text-sm text-slate-500">No activity recorded yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {analyticsEvents.slice(0, 12).map((ev) => (
                      <div key={ev.id} className="py-2.5 flex items-center justify-between gap-4">
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {ev.eventType} · {ev.path}
                        </span>
                        <span className="font-mono text-slate-500">{ev.dateKey}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : tab === 'courses' ? (
            <AdminCourseStudio courses={courses} videos={videos} onRefresh={loadAllAdminData} />
          ) : tab === 'posters' ? (
            <AdminPosterManager
              courses={courses}
              lessons={lessons}
              posters={posters}
              onRefresh={loadAllAdminData}
            />
          ) : tab === 'youtube_videos' ? (
            <AdminYouTubeManager
              courses={courses}
              lessons={lessons}
              onRefresh={loadAllAdminData}
            />
          ) : tab === 'videos' ? (
            <AdminVideoLibrary
              courses={courses}
              lessons={lessons}
              videos={videos}
              onRefresh={loadAllAdminData}
            />
          ) : tab === 'content_library' ? (
            <AdminContentLibrary
              courses={courses}
              lessons={lessons}
              posters={posters}
              videos={videos}
              onRefresh={loadAllAdminData}
              onJumpToPosterEdit={() => setTab('posters')}
            />
          ) : tab === 'categories' ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Course Categories ({categories.length})
                </h2>
                <button
                  onClick={handleInitStandardSubjects}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Load Standard 13 Subjects
                </button>
              </div>

              <form onSubmit={handleAddCategory} className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <input
                  required
                  type="text"
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="Category Name"
                  className="sm:col-span-4 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-sm"
                />
                <input
                  type="text"
                  value={catDesc}
                  onChange={(e) => setCatDesc(e.target.value)}
                  placeholder="Short description (optional)"
                  className="sm:col-span-6 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-sm"
                />
                <button
                  type="submit"
                  style={{ backgroundColor: siteSettings.accentColor || '#0284c7' }}
                  className="sm:col-span-2 py-2 px-4 rounded-xl text-sm font-semibold text-white"
                >
                  Add
                </button>
              </form>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {categories.map((c) => (
                  <div key={c.id} className="py-3 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        {c.name}
                      </p>
                      {c.description && (
                        <p className="text-xs text-slate-500">{c.description}</p>
                      )}
                    </div>
                    <button
                      onClick={async () => {
                        await deleteCategory(c.id);
                        await refreshCategories();
                      }}
                      className="p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : tab === 'exams' ? (
            <div className="space-y-8">
              {/* Create Exam */}
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Create Course Quiz or Final Exam
                </h2>
                <form onSubmit={handleSaveExam} className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">Course</label>
                      <select
                        required
                        value={examCourseId}
                        onChange={(e) => setExamCourseId(e.target.value)}
                        className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-sm"
                      >
                        <option value="">Select course...</option>
                        {courses.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.title}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">Title</label>
                      <input
                        required
                        type="text"
                        value={examTitle}
                        onChange={(e) => setExamTitle(e.target.value)}
                        placeholder="e.g., Final Assessment"
                        className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">Type</label>
                      <select
                        value={examType}
                        onChange={(e) => setExamType(e.target.value as 'quiz' | 'final')}
                        className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-sm"
                      >
                        <option value="quiz">Course Quiz</option>
                        <option value="final">Final Examination</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">
                        Passing Score (%)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={passingScore}
                        onChange={(e) => setPassingScore(Number(e.target.value))}
                        className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-500 mb-1">
                        Max Attempts
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={maxAttempts}
                        onChange={(e) => setMaxAttempts(Number(e.target.value))}
                        className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-sm font-mono"
                      />
                    </div>
                    <div className="flex items-end pb-2">
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={allowRetake}
                          onChange={(e) => setAllowRetake(e.target.checked)}
                        />
                        <span>Allow Retakes</span>
                      </label>
                    </div>
                  </div>

                  {/* Question Builder */}
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Add Question ({questions.length} added)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <select
                        value={qType}
                        onChange={(e) => {
                          const t = e.target.value as QuestionType;
                          setQType(t);
                          if (t === 'tf') setQCorrect('True');
                        }}
                        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-xs"
                      >
                        <option value="mcq">Multiple Choice</option>
                        <option value="tf">True / False</option>
                        <option value="written">Written Question</option>
                      </select>
                      <input
                        type="number"
                        min={1}
                        value={qPoints}
                        onChange={(e) => setQPoints(Number(e.target.value))}
                        placeholder="Points"
                        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-xs font-mono"
                      />
                    </div>
                    <input
                      type="text"
                      value={qPrompt}
                      onChange={(e) => setQPrompt(e.target.value)}
                      placeholder="Enter question prompt..."
                      className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-sm"
                    />
                    {qType === 'mcq' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <textarea
                          rows={3}
                          value={qOptionsText}
                          onChange={(e) => setQOptionsText(e.target.value)}
                          placeholder="One option per line"
                          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-xs"
                        />
                        <input
                          type="text"
                          value={qCorrect}
                          onChange={(e) => setQCorrect(e.target.value)}
                          placeholder="Exact correct option text"
                          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-xs h-10"
                        />
                      </div>
                    )}
                    {qType === 'tf' && (
                      <select
                        value={qCorrect}
                        onChange={(e) => setQCorrect(e.target.value)}
                        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 text-xs"
                      >
                        <option value="True">True</option>
                        <option value="False">False</option>
                      </select>
                    )}
                    <button
                      type="button"
                      onClick={handleAddQuestion}
                      className="px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Question to Exam</span>
                    </button>

                    {questions.length > 0 && (
                      <ul className="space-y-1 pt-2 text-xs text-slate-600 dark:text-slate-300">
                        {questions.map((q, idx) => (
                          <li key={q.id} className="flex justify-between">
                            <span>
                              {idx + 1}. [{q.type.toUpperCase()}] {q.prompt}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setQuestions((prev) => prev.filter((item) => item.id !== q.id))
                              }
                              className="text-rose-600"
                            >
                              Remove
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={questions.length === 0 || !examCourseId}
                    style={{ backgroundColor: siteSettings.accentColor || '#0284c7' }}
                    className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white disabled:opacity-50"
                  >
                    Publish Exam
                  </button>
                </form>
              </section>

              {/* Exams List */}
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Published Exams ({exams.length})
                </h3>
                {exams.length === 0 ? (
                  <p className="text-sm text-slate-500">No exams created yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {exams.map((ex) => (
                      <div key={ex.id} className="py-3 flex items-center justify-between gap-4">
                        <div>
                          <p className="text-sm font-semibold text-slate-900 dark:text-white">
                            {ex.title}
                          </p>
                          <p className="text-xs text-slate-500">
                            {courseMap.get(ex.courseId)?.title || ex.courseId} · {ex.questions.length} Qs · Pass {ex.passingScore}%
                          </p>
                        </div>
                        <button
                          onClick={async () => {
                            await deleteExam(ex.id);
                            await loadAllAdminData();
                          }}
                          className="p-1.5 text-rose-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Submissions Grading Queue */}
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Student Submissions & Written Grading ({submissions.length})
                </h3>
                {submissions.length === 0 ? (
                  <p className="text-sm text-slate-500">No student exam submissions yet.</p>
                ) : (
                  <div className="space-y-4">
                    {submissions.map((sub) => {
                      const draft = gradeInputs[sub.id] || {
                        score: sub.scorePercent,
                        passed: sub.passed,
                        feedback: sub.adminFeedback || '',
                      };
                      const examObj = exams.find((e) => e.id === sub.examId);
                      return (
                        <div
                          key={sub.id}
                          className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3 text-xs"
                        >
                          <div className="flex flex-wrap justify-between gap-2">
                            <span className="font-bold text-sm text-slate-900 dark:text-white">
                              {sub.studentName} · {examObj?.title || sub.examId}
                            </span>
                            <span className="font-mono">
                              Score: {sub.scorePercent}% · {sub.status}
                            </span>
                          </div>
                          <div className="bg-slate-50 dark:bg-slate-950 p-3 rounded-lg space-y-1">
                            {Object.entries(sub.answers).map(([qid, ans]) => (
                              <p key={qid}>
                                <span className="text-slate-500">{qid}:</span> {ans}
                              </p>
                            ))}
                          </div>
                          <div className="flex flex-wrap items-center gap-3">
                            <input
                              type="number"
                              min={0}
                              max={100}
                              value={draft.score}
                              onChange={(e) =>
                                setGradeInputs((prev) => ({
                                  ...prev,
                                  [sub.id]: { ...draft, score: Number(e.target.value) },
                                }))
                              }
                              className="w-20 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded px-2 py-1 font-mono"
                            />
                            <label className="flex items-center gap-1.5">
                              <input
                                type="checkbox"
                                checked={draft.passed}
                                onChange={(e) =>
                                  setGradeInputs((prev) => ({
                                    ...prev,
                                    [sub.id]: { ...draft, passed: e.target.checked },
                                  }))
                                }
                              />
                              <span>Passed</span>
                            </label>
                            <input
                              type="text"
                              value={draft.feedback}
                              onChange={(e) =>
                                setGradeInputs((prev) => ({
                                  ...prev,
                                  [sub.id]: { ...draft, feedback: e.target.value },
                                }))
                              }
                              placeholder="Instructor feedback..."
                              className="flex-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded px-2.5 py-1"
                            />
                            <button
                              onClick={async () => {
                                await adminGradeSubmission(
                                  sub.id,
                                  sub.userId,
                                  examObj?.title || 'Course Exam',
                                  draft.score,
                                  draft.passed,
                                  draft.feedback
                                );
                                await loadAllAdminData();
                              }}
                              className="px-3 py-1.5 rounded-lg bg-sky-600 text-white font-semibold"
                            >
                              Save Grade
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          ) : tab === 'students' ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Registered Students ({users.length})
              </h2>
              {users.length === 0 ? (
                <p className="text-sm text-slate-500">No students registered yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="py-3 pe-4">Name</th>
                        <th className="py-3 px-4">Email</th>
                        <th className="py-3 px-4">Role</th>
                        <th className="py-3 px-4">Points / Lvl</th>
                        <th className="py-3 ps-4">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {users.map((u) => (
                        <tr key={u.uid}>
                          <td className="py-3 pe-4 font-medium">{u.displayName}</td>
                          <td className="py-3 px-4 text-xs text-slate-500">{u.email}</td>
                          <td className="py-3 px-4 text-xs capitalize">{u.role}</td>
                          <td className="py-3 px-4 font-mono tabular-nums text-xs">
                            {u.points} pts · Lvl {u.level}
                          </td>
                          <td className="py-3 ps-4">
                            {u.role !== 'admin' && (
                              <button
                                onClick={async () => {
                                  await adminUpdateUser(u.uid, { suspended: !u.suspended });
                                  await loadAllAdminData();
                                }}
                                className={`text-xs font-semibold ${
                                  u.suspended ? 'text-emerald-600' : 'text-rose-600'
                                }`}
                              >
                                {u.suspended ? 'Restore' : 'Suspend'}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : tab === 'certificates' ? (
            <div className="space-y-6">
              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Issue Free Verified Certificate
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <select
                    value={manualCertUserId}
                    onChange={(e) => setManualCertUserId(e.target.value)}
                    className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-sm"
                  >
                    <option value="">Select student...</option>
                    {users.map((u) => (
                      <option key={u.uid} value={u.uid}>
                        {u.displayName} ({u.email})
                      </option>
                    ))}
                  </select>
                  <select
                    value={manualCertCourseId}
                    onChange={(e) => setManualCertCourseId(e.target.value)}
                    className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-sm"
                  >
                    <option value="">Select course...</option>
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                  <button
                    disabled={!manualCertUserId || !manualCertCourseId}
                    onClick={async () => {
                      const u = users.find((x) => x.uid === manualCertUserId);
                      const c = courses.find((x) => x.id === manualCertCourseId);
                      if (u && c) {
                        await issueCertificateIfEligible({
                          userId: u.uid,
                          studentName: u.displayName,
                          course: c,
                        });
                        await loadAllAdminData();
                      }
                    }}
                    style={{ backgroundColor: siteSettings.accentColor || '#0284c7' }}
                    className="py-2 px-4 rounded-xl text-sm font-semibold text-white disabled:opacity-50"
                  >
                    Award Certificate
                  </button>
                </div>
              </section>

              <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Issued Certificates ({certificates.length})
                </h3>
                {certificates.length === 0 ? (
                  <p className="text-sm text-slate-500">No certificates issued yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {certificates.map((cert) => (
                      <div key={cert.id} className="py-3 flex items-center justify-between gap-4">
                        <div>
                          <p className="text-xs font-mono text-sky-600">{cert.certificateId}</p>
                          <p className="text-sm font-semibold">
                            {cert.studentName} — {cert.courseTitle}
                          </p>
                        </div>
                        <button
                          onClick={async () => {
                            await toggleCertificateRevoked(cert.certificateId, !cert.revoked);
                            await loadAllAdminData();
                          }}
                          className={`text-xs font-semibold ${
                            cert.revoked ? 'text-emerald-600' : 'text-rose-600'
                          }`}
                        >
                          {cert.revoked ? 'Reinstate' : 'Revoke'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          ) : tab === 'announcements' ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-6">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Publish Global Platform Announcement
              </h2>
              <form onSubmit={handlePublishAnnouncement} className="space-y-4">
                <input
                  required
                  type="text"
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  placeholder="Announcement Headline"
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
                />
                <textarea
                  required
                  rows={3}
                  value={annMsg}
                  onChange={(e) => setAnnMsg(e.target.value)}
                  placeholder="Write an educational announcement for all students..."
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
                />
                <button
                  type="submit"
                  style={{ backgroundColor: siteSettings.accentColor || '#0284c7' }}
                  className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white"
                >
                  Publish to All Students
                </button>
              </form>

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <h3 className="text-sm font-semibold">Published Announcements ({announcements.length})</h3>
                {announcements.map((a) => (
                  <div
                    key={a.id}
                    className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                  >
                    <p className="text-sm font-semibold">{a.title}</p>
                    <p className="text-xs text-slate-500 mt-1">{a.message}</p>
                  </div>
                ))}
              </div>
            </div>
          ) : tab === 'ai_monitor' ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                AI Personal Tutor Monitoring ({aiLogs.length})
              </h2>
              {aiLogs.length === 0 ? (
                <p className="text-sm text-slate-500">No AI Tutor conversations logged yet.</p>
              ) : (
                <div className="space-y-3 max-h-[650px] overflow-y-auto">
                  {aiLogs.map((log) => (
                    <div
                      key={log.id}
                      className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2 text-xs"
                    >
                      <div className="flex flex-wrap justify-between gap-2 text-slate-500">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {log.userName} · {log.language} · {log.mode}
                        </span>
                        <span>{log.courseTitle || 'General Study'}</span>
                      </div>
                      <p className="font-medium text-sky-700 dark:text-sky-300">
                        Q: {log.question}
                      </p>
                      <p className="text-slate-600 dark:text-slate-300 line-clamp-3">
                        A: {log.answer}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : tab === 'analytics' ? (
            <AdminAnalyticsPanel
              events={analyticsEvents}
              users={users}
              courses={courses}
              enrollments={enrollments}
            />
          ) : (
            /* Website Settings */
            <form
              onSubmit={handleSaveWebsiteSettings}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5"
            >
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Website Branding, Languages & Feature Controls
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    Website Name
                  </label>
                  <input
                    required
                    type="text"
                    value={settingsDraft.siteName}
                    onChange={(e) =>
                      setSettingsDraft((s) => ({ ...s, siteName: e.target.value }))
                    }
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    Primary Accent Color
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={settingsDraft.accentColor}
                      onChange={(e) =>
                        setSettingsDraft((s) => ({ ...s, accentColor: e.target.value }))
                      }
                      className="w-12 h-10 rounded border border-slate-200 dark:border-slate-700"
                    />
                    <input
                      type="text"
                      value={settingsDraft.accentColor}
                      onChange={(e) =>
                        setSettingsDraft((s) => ({ ...s, accentColor: e.target.value }))
                      }
                      className="flex-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-sm font-mono"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Logo URL or Upload Custom Logo
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={settingsDraft.logoUrl || ''}
                    onChange={(e) =>
                      setSettingsDraft((s) => ({ ...s, logoUrl: e.target.value }))
                    }
                    placeholder="/api/media/... or https://..."
                    className="flex-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2 text-sm"
                  />
                  <label className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Logo</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const token = await getIdToken();
                        if (!token) return;
                        const form = new FormData();
                        form.append('file', file);
                        const res = await fetch('/api/uploads/file', {
                          method: 'POST',
                          headers: { Authorization: `Bearer ${token}` },
                          body: form,
                        });
                        const data = await res.json();
                        if (res.ok && data.url) {
                          setSettingsDraft((s) => ({ ...s, logoUrl: data.url }));
                        }
                      }}
                    />
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Platform Tagline
                </label>
                <input
                  type="text"
                  value={settingsDraft.tagline}
                  onChange={(e) =>
                    setSettingsDraft((s) => ({ ...s, tagline: e.target.value }))
                  }
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Homepage Hero Headline
                </label>
                <input
                  type="text"
                  value={settingsDraft.heroTitle}
                  onChange={(e) =>
                    setSettingsDraft((s) => ({ ...s, heroTitle: e.target.value }))
                  }
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Homepage Hero Subtitle
                </label>
                <textarea
                  rows={2}
                  value={settingsDraft.heroSubtitle}
                  onChange={(e) =>
                    setSettingsDraft((s) => ({ ...s, heroSubtitle: e.target.value }))
                  }
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-2">
                  Supported Interface Languages
                </label>
                <div className="flex flex-wrap gap-3">
                  {ALL_LANGUAGES.map((lang) => {
                    const checked = settingsDraft.supportedLanguages.includes(lang.code);
                    return (
                      <label key={lang.code} className="flex items-center gap-1.5 text-xs">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...settingsDraft.supportedLanguages, lang.code]
                              : settingsDraft.supportedLanguages.filter((x) => x !== lang.code);
                            if (next.length > 0) {
                              setSettingsDraft((s) => ({ ...s, supportedLanguages: next }));
                            }
                          }}
                        />
                        <span>{lang.nativeName}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 mb-2">
                  Enabled Platform Features
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  {(
                    [
                      ['aiTutorEnabled', 'AI Personal Tutor'],
                      ['communityEnabled', 'Learning Community'],
                      ['certificatesEnabled', 'Free Certificates'],
                      ['gamificationEnabled', 'Points & Badges'],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={settingsDraft.features[key]}
                        onChange={(e) =>
                          setSettingsDraft((s) => ({
                            ...s,
                            features: { ...s.features, [key]: e.target.checked },
                          }))
                        }
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              </div>

              {settingsMsg && (
                <p className="text-xs font-medium text-emerald-600">{settingsMsg}</p>
              )}

              <button
                type="submit"
                disabled={savingSettings}
                style={{ backgroundColor: settingsDraft.accentColor || '#0284c7' }}
                className="px-6 py-2.5 rounded-xl text-sm font-semibold text-white disabled:opacity-50"
              >
                {savingSettings ? 'Saving Settings...' : 'Save Website Settings'}
              </button>
            </form>
          )}
        </main>
      </div>
    </div>
  );
}
