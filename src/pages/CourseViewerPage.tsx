import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Bookmark,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Download,
  ExternalLink,
  FileText,
  PlayCircle,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import {
  Certificate,
  Chapter,
  Course,
  Enrollment,
  Exam,
  ExamSubmission,
  Lesson,
} from '../types';
import {
  awardStudentProgress,
  enrollInCourse,
  fetchChapters,
  fetchCourseById,
  fetchCourseExams,
  fetchLessons,
  fetchStudentCertificates,
  fetchStudentEnrollments,
  fetchStudentExamSubmissions,
  issueCertificateIfEligible,
  logAnalyticsEvent,
  recordLessonView,
  submitExamAttempt,
  updateEnrollmentProgress,
  updateOwnUserProfile,
} from '../lib/db';
import { VideoLearningPlayer } from '../components/VideoLearningPlayer';
import { downloadCertificatePdf } from '../lib/certificatePdf';
import { formatFriendlyError } from '../lib/errors';

export function CourseViewerPage() {
  const {
    profile,
    setProfileState,
    isAdmin,
    activeCourseId,
    siteSettings,
    setView,
    t,
  } = useApp();

  const [course, setCourse] = useState<Course | null>(null);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [submissions, setSubmissions] = useState<ExamSubmission[]>([]);
  const [courseCert, setCourseCert] = useState<Certificate | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionError, setActionError] = useState<string | null>(null);

  const [activeLessonId, setActiveLessonId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'lesson' | 'exams'>('lesson');

  // Exam Runner State
  const [activeExam, setActiveExam] = useState<Exam | null>(null);
  const [examAnswers, setExamAnswers] = useState<Record<string, string>>({});
  const [submittingExam, setSubmittingExam] = useState(false);
  const [lastSubmission, setLastSubmission] = useState<ExamSubmission | null>(null);

  const loadCourseData = useCallback(async () => {
    if (!activeCourseId) return;
    setLoading(true);
    try {
      const [c, chaps, less, exList] = await Promise.all([
        fetchCourseById(activeCourseId),
        fetchChapters(activeCourseId),
        fetchLessons(activeCourseId),
        profile ? fetchCourseExams(activeCourseId, isAdmin).catch(() => []) : Promise.resolve([]),
      ]);
      setCourse(c);
      setChapters(chaps);
      setLessons(less);
      setExams(exList);

      logAnalyticsEvent('course_view', `/courses/${activeCourseId}`, {
        userId: profile?.uid,
        courseId: activeCourseId,
      });

      if (profile) {
        const [enrollments, subs, certs] = await Promise.all([
          fetchStudentEnrollments(profile.uid).catch(() => []),
          fetchStudentExamSubmissions(profile.uid).catch(() => []),
          fetchStudentCertificates(profile.uid).catch(() => []),
        ]);
        const foundEnroll = enrollments.find((e) => e.courseId === activeCourseId) || null;
        setEnrollment(foundEnroll);
        setSubmissions(subs.filter((s) => s.courseId === activeCourseId));
        setCourseCert(certs.find((cert) => cert.courseId === activeCourseId) || null);

        // Resume where student stopped
        if (foundEnroll?.lastLessonId && less.some((l) => l.id === foundEnroll.lastLessonId)) {
          setActiveLessonId(foundEnroll.lastLessonId);
        } else if (less.length > 0) {
          setActiveLessonId(less[0].id);
        }
      } else if (less.length > 0) {
        setActiveLessonId(less[0].id);
      }
    } catch (err) {
      console.error('Error loading course:', err);
    } finally {
      setLoading(false);
    }
  }, [activeCourseId, isAdmin, profile]);

  useEffect(() => {
    loadCourseData();
  }, [loadCourseData]);

  const activeLesson = useMemo(
    () => lessons.find((l) => l.id === activeLessonId) || lessons[0] || null,
    [lessons, activeLessonId]
  );

  // Record lesson view when lesson switches
  useEffect(() => {
    if (course && activeLesson) {
      recordLessonView(course.id, activeLesson.id, profile?.uid);
    }
  }, [course?.id, activeLesson?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleEnroll = async () => {
    if (!profile) {
      setView('auth');
      return;
    }
    if (!course) return;
    setActionError(null);
    try {
      const enr = await enrollInCourse(profile.uid, course.id);
      setEnrollment(enr);
    } catch (err) {
      setActionError(formatFriendlyError(err, 'Could not enroll right now. Please try again.'));
    }
  };

  const handleSaveBookmark = async () => {
    if (!profile || !course) {
      setView('auth');
      return;
    }
    setActionError(null);
    const prevIds = profile.savedCourseIds || [];
    const set = new Set(prevIds);
    if (set.has(course.id)) set.delete(course.id);
    else set.add(course.id);
    const next = Array.from(set);
    setProfileState({ ...profile, savedCourseIds: next });
    try {
      await updateOwnUserProfile(profile.uid, { savedCourseIds: next });
    } catch (err) {
      setProfileState({ ...profile, savedCourseIds: prevIds });
      setActionError(formatFriendlyError(err, 'Could not save bookmark. Please try again.'));
    }
  };

  const handleSaveVideoPosition = async (positionSec: number) => {
    if (!enrollment || !activeLesson || !course) return;
    try {
      const updated = await updateEnrollmentProgress(enrollment, {
        lastLessonId: activeLesson.id,
        lastPositionSec: positionSec,
        totalLessons: lessons.length,
      });
      setEnrollment(updated);
    } catch {
      // silent non-blocking progress save
    }
  };

  const checkAndAwardCertificate = async (
    updatedEnroll: Enrollment,
    latestSubs: ExamSubmission[],
    currentProfile = profile
  ) => {
    if (!currentProfile || !course || !siteSettings.features.certificatesEnabled) return;
    const lessonsDone =
      lessons.length > 0 && updatedEnroll.completedLessonIds.length >= lessons.length;
    if (!lessonsDone) return;

    // Require passing every published exam for this course (if any exist)
    const allExamsPassed = exams.every((ex) =>
      latestSubs.some((s) => s.examId === ex.id && s.passed)
    );

    if (allExamsPassed) {
      const cert = await issueCertificateIfEligible({
        userId: currentProfile.uid,
        studentName: currentProfile.displayName,
        course,
      });
      setCourseCert(cert);
      const nextProfile = await awardStudentProgress(currentProfile, 100, 'course_graduate');
      setProfileState(nextProfile);
    }
  };

  const handleToggleLessonComplete = async () => {
    if (!profile || !course || !activeLesson) {
      setView('auth');
      return;
    }
    setActionError(null);
    try {
      let currentEnroll = enrollment;
      if (!currentEnroll) {
        currentEnroll = await enrollInCourse(profile.uid, course.id);
      }

      const completedSet = new Set(currentEnroll.completedLessonIds);
      const wasDone = completedSet.has(activeLesson.id);
      if (wasDone) {
        completedSet.delete(activeLesson.id);
      } else {
        completedSet.add(activeLesson.id);
      }

      const updated = await updateEnrollmentProgress(currentEnroll, {
        completedLessonIds: Array.from(completedSet),
        lastLessonId: activeLesson.id,
        totalLessons: lessons.length,
      });
      setEnrollment(updated);

      if (!wasDone) {
        const nextProfile = await awardStudentProgress(profile, 25, 'first_lesson');
        setProfileState(nextProfile);
        await checkAndAwardCertificate(updated, submissions, nextProfile);
      }
    } catch (err) {
      setActionError(formatFriendlyError(err, 'Could not update lesson completion. Please try again.'));
    }
  };

  const handleExamSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !activeExam) return;
    setSubmittingExam(true);
    setActionError(null);
    try {
      const priorAttempts = submissions.filter((s) => s.examId === activeExam.id).length;
      const sub = await submitExamAttempt({
        exam: activeExam,
        userId: profile.uid,
        studentName: profile.displayName,
        answers: examAnswers,
        attemptNumber: priorAttempts + 1,
      });
      const nextSubs = [sub, ...submissions];
      setSubmissions(nextSubs);
      setLastSubmission(sub);

      if (sub.passed) {
        const nextProfile = await awardStudentProgress(profile, 50, 'exam_ace');
        setProfileState(nextProfile);
        if (enrollment) {
          await checkAndAwardCertificate(enrollment, nextSubs, nextProfile);
        }
      }
    } catch (err) {
      setActionError(formatFriendlyError(err, 'Could not submit exam. Please try again.'));
    } finally {
      setSubmittingExam(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="h-96 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl animate-pulse" />
      </div>
    );
  }

  if (!course) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Course Not Found
        </h1>
        <button
          onClick={() => setView('courses')}
          className="px-4 py-2 rounded-lg bg-sky-600 text-white text-sm font-medium"
        >
          Back to Courses
        </button>
      </div>
    );
  }

  const isSaved = profile?.savedCourseIds?.includes(course.id);
  const isLessonCompleted = activeLesson
    ? enrollment?.completedLessonIds.includes(activeLesson.id)
    : false;

  const groupedLessons = chapters.map((chap) => ({
    chapter: chap,
    lessons: lessons.filter((l) => l.chapterId === chap.id),
  }));
  const ungroupedLessons = lessons.filter(
    (l) => !chapters.some((c) => c.id === l.chapterId)
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {actionError && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-200 flex items-center justify-between gap-3">
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="font-semibold hover:underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}
      {/* Top Course Breadcrumb & Action Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            onClick={() => setView('courses')}
            className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Catalog</span>
          </button>

          <div className="flex items-center gap-2.5">
            <button
              onClick={handleSaveBookmark}
              className={`px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 ${
                isSaved
                  ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-500 text-sky-700 dark:text-sky-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>{isSaved ? 'Saved' : 'Save Course'}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {course.thumbnailUrl && (
            <div className="lg:col-span-4 aspect-video lg:aspect-4/3 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950">
              <img
                src={course.thumbnailUrl}
                alt={course.title}
                className="w-full h-full object-cover"
              />
            </div>
          )}

          <div className={`${course.thumbnailUrl ? 'lg:col-span-5' : 'lg:col-span-8'} space-y-2`}>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>{course.category}</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{course.difficulty}</span>
              <span aria-hidden="true">·</span>
              <span>{course.language}</span>
              {course.duration && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{course.duration}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="text-emerald-700 dark:text-emerald-400 font-medium">100% Free</span>
            </div>

            <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
              {course.title}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {course.description}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
              Instructor: <span className="font-medium text-slate-800 dark:text-slate-200">{course.instructorName}</span>
              {course.instructorBio ? ` — ${course.instructorBio}` : ''}
            </p>
          </div>

          <div className={`${course.thumbnailUrl ? 'lg:col-span-3' : 'lg:col-span-4'} flex flex-col items-stretch sm:items-end justify-end gap-3`}>
            {courseCert ? (
              <button
                onClick={() => downloadCertificatePdf(courseCert, siteSettings.siteName)}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center justify-center gap-2"
              >
                <Award className="w-4 h-4" />
                <span>Download Free Certificate</span>
              </button>
            ) : enrollment ? (
              <div className="w-full space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 dark:text-slate-300 font-medium">Course Progress</span>
                  <span className="font-mono tabular-nums font-semibold text-sky-600 dark:text-sky-400">
                    {enrollment.progressPercent}%
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-sky-600 transition-all"
                    style={{ width: `${enrollment.progressPercent}%` }}
                  />
                </div>
              </div>
            ) : (
              <button
                onClick={handleEnroll}
                style={{ backgroundColor: siteSettings.accentColor || '#0284c7' }}
                className="px-6 py-3 rounded-xl text-sm font-semibold text-white hover:opacity-90"
              >
                {t('courses.enrollFree')}
              </button>
            )}
          </div>
        </div>

        {/* Learning Objectives */}
        {course.objectives?.length > 0 && (
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
            <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
              Learning Objectives
            </h2>
            <ul className="grid grid-cols-1 md:grid-cols-2 gap-1.5 text-xs text-slate-600 dark:text-slate-400">
              {course.objectives.map((obj, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{obj}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Main Workspace Grid: Curriculum Sidebar | Stage | AI Tutor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Curriculum & Exam Sidebar */}
        <aside className="lg:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1 bg-slate-50 dark:bg-slate-950/50">
            <button
              onClick={() => setActiveTab('lesson')}
              className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === 'lesson'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Lessons ({lessons.length})
            </button>
            <button
              onClick={() => setActiveTab('exams')}
              className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === 'exams'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Exams ({exams.length})
            </button>
          </div>

          {activeTab === 'lesson' ? (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[600px] overflow-y-auto">
              {lessons.length === 0 ? (
                <p className="p-4 text-xs text-slate-500">No lessons published in this course yet.</p>
              ) : (
                <>
                  {groupedLessons.map(({ chapter, lessons: chapLessons }) => (
                    <div key={chapter.id} className="p-3 space-y-1.5">
                      <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200 px-1">
                        {chapter.title}
                      </h3>
                      {chapLessons.map((les) => {
                        const done = enrollment?.completedLessonIds.includes(les.id);
                        const active = activeLesson?.id === les.id;
                        return (
                          <button
                            key={les.id}
                            onClick={() => setActiveLessonId(les.id)}
                            className={`w-full text-start px-2.5 py-2 rounded-lg text-xs flex items-center justify-between gap-2 transition-colors ${
                              active
                                ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 font-medium'
                                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              {les.thumbnailUrl ? (
                                <img
                                  src={les.thumbnailUrl}
                                  alt=""
                                  className="w-8 h-5 rounded object-cover shrink-0 border border-slate-200 dark:border-slate-700"
                                />
                              ) : (
                                <PlayCircle className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span className="truncate">{les.title}</span>
                            </span>
                            {done && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  ))}
                  {ungroupedLessons.length > 0 && (
                    <div className="p-3 space-y-1.5">
                      {ungroupedLessons.map((les) => {
                        const done = enrollment?.completedLessonIds.includes(les.id);
                        const active = activeLesson?.id === les.id;
                        return (
                          <button
                            key={les.id}
                            onClick={() => setActiveLessonId(les.id)}
                            className={`w-full text-start px-2.5 py-2 rounded-lg text-xs flex items-center justify-between gap-2 ${
                              active
                                ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 font-medium'
                                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              {les.thumbnailUrl ? (
                                <img
                                  src={les.thumbnailUrl}
                                  alt=""
                                  className="w-8 h-5 rounded object-cover shrink-0 border border-slate-200 dark:border-slate-700"
                                />
                              ) : (
                                <PlayCircle className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span className="truncate">{les.title}</span>
                            </span>
                            {done && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="p-3 space-y-2">
              {!profile ? (
                <div className="p-3 text-xs text-slate-500 space-y-2">
                  <p>Sign in with Google to take course quizzes and final exams.</p>
                  <button
                    onClick={() => setView('auth')}
                    className="px-3 py-1.5 rounded-lg bg-sky-600 text-white font-medium"
                  >
                    Sign In
                  </button>
                </div>
              ) : exams.length === 0 ? (
                <p className="p-2 text-xs text-slate-500">No exams attached to this course yet.</p>
              ) : (
                exams.map((ex) => {
                  const exSubs = submissions.filter((s) => s.examId === ex.id);
                  const bestPassed = exSubs.some((s) => s.passed);
                  return (
                    <button
                      key={ex.id}
                      onClick={() => {
                        setActiveExam(ex);
                        setExamAnswers({});
                        setLastSubmission(null);
                      }}
                      className={`w-full text-start p-3 rounded-lg border text-xs space-y-1 transition-colors ${
                        activeExam?.id === ex.id
                          ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-500'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {ex.title}
                        </span>
                        {bestPassed && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
                      </div>
                      <p className="text-slate-500 dark:text-slate-400">
                        {ex.type === 'final' ? 'Final Exam' : 'Quiz'} · Pass: {ex.passingScore}% ·{' '}
                        {ex.questions.length} Qs
                      </p>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </aside>

        {/* Main Learning Stage */}
        <main className="lg:col-span-9 space-y-6">
          {activeTab === 'lesson' ? (
            activeLesson ? (
              <>
                <VideoLearningPlayer
                  videoType={activeLesson.videoType}
                  youtubeVideoId={activeLesson.youtubeVideoId}
                  uploadedVideoUrl={activeLesson.uploadedVideoUrl}
                  posterUrl={activeLesson.thumbnailUrl || course.thumbnailUrl}
                  title={activeLesson.title}
                  initialPositionSec={
                    enrollment?.lastLessonId === activeLesson.id ? enrollment.lastPositionSec : 0
                  }
                  onProgressSave={handleSaveVideoPosition}
                />

                {activeLesson.videoType === 'none' && activeLesson.thumbnailUrl && (
                  <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 aspect-video">
                    <img
                      src={activeLesson.thumbnailUrl}
                      alt={activeLesson.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                    <div>
                      <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                        {activeLesson.title}
                      </h2>
                      {activeLesson.description && (
                        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                          {activeLesson.description}
                        </p>
                      )}
                    </div>

                    <button
                      onClick={handleToggleLessonComplete}
                      className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-colors ${
                        isLessonCompleted
                          ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                          : 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90'
                      }`}
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{isLessonCompleted ? 'Completed' : 'Mark Complete'}</span>
                    </button>
                  </div>

                  {activeLesson.contentMarkdown && (
                    <div className="prose prose-slate dark:prose-invert max-w-none text-sm leading-relaxed whitespace-pre-wrap">
                      {activeLesson.contentMarkdown}
                    </div>
                  )}

                  {/* PDF Materials & Resources */}
                  {(activeLesson.pdfMaterials?.length > 0 || activeLesson.resources?.length > 0) && (
                    <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                      <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Study Materials & Downloads
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {activeLesson.pdfMaterials.map((pdf, i) => (
                          <a
                            key={`pdf-${i}`}
                            href={pdf.url}
                            target="_blank"
                            rel="noreferrer"
                            className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-sky-500 flex items-center justify-between gap-2 text-xs"
                          >
                            <span className="flex items-center gap-2 font-medium text-slate-800 dark:text-slate-200 truncate">
                              <FileText className="w-4 h-4 text-rose-600 shrink-0" />
                              <span className="truncate">{pdf.title}</span>
                            </span>
                            <Download className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          </a>
                        ))}
                        {activeLesson.resources.map((res, i) => (
                          <a
                            key={`res-${i}`}
                            href={res.url}
                            target="_blank"
                            rel="noreferrer"
                            className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-sky-500 flex items-center justify-between gap-2 text-xs"
                          >
                            <span className="flex items-center gap-2 font-medium text-slate-800 dark:text-slate-200 truncate">
                              <BookOpen className="w-4 h-4 text-sky-600 shrink-0" />
                              <span className="truncate">{res.title}</span>
                            </span>
                            <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500">
                Select a lesson from the curriculum sidebar to start studying.
              </div>
            )
          ) : (
            /* Exam & Quiz Runner */
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
              {!activeExam ? (
                <div className="text-center py-8 space-y-2">
                  <ClipboardCheck className="w-8 h-8 text-sky-600 mx-auto" />
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    Select an Assessment
                  </h2>
                  <p className="text-xs text-slate-500">
                    Choose a quiz or final examination from the sidebar to begin.
                  </p>
                </div>
              ) : (
                <>
                  <div className="pb-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                        {activeExam.title}
                      </h2>
                      <p className="text-xs text-slate-500 mt-1">
                        Passing Score: {activeExam.passingScore}% · Max Attempts: {activeExam.maxAttempts}
                      </p>
                    </div>
                  </div>

                  {(() => {
                    const prevAttempts = submissions.filter((s) => s.examId === activeExam.id);
                    const reachedLimit =
                      (!activeExam.allowRetake && prevAttempts.length >= 1) ||
                      prevAttempts.length >= activeExam.maxAttempts;

                    if (lastSubmission) {
                      return (
                        <div className="space-y-4">
                          <div
                            className={`p-5 rounded-xl border ${
                              lastSubmission.passed
                                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800'
                                : 'bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-800'
                            }`}
                          >
                            <p className="text-sm font-semibold text-slate-900 dark:text-white">
                              {lastSubmission.status === 'pending_review'
                                ? `Submitted for Review · Auto-graded portion: ${lastSubmission.scorePercent}%`
                                : lastSubmission.passed
                                  ? `Passed! Score: ${lastSubmission.scorePercent}%`
                                  : `Score: ${lastSubmission.scorePercent}% (Passing required: ${activeExam.passingScore}%)`}
                            </p>
                          </div>

                          {/* Answer review + AI Mistake Explainer */}
                          <div className="space-y-3">
                            {activeExam.questions.map((q, idx) => {
                              const given = lastSubmission.answers[q.id] || '(No answer)';
                              const isWrong =
                                q.type !== 'written' &&
                                given.trim().toLowerCase() !== q.correctAnswer.trim().toLowerCase();
                              return (
                                <div
                                  key={q.id}
                                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2 text-xs"
                                >
                                  <p className="font-semibold text-slate-900 dark:text-white">
                                    {idx + 1}. {q.prompt}
                                  </p>
                                  <p className="text-slate-600 dark:text-slate-300">
                                    Your answer: <span className="font-medium">{given}</span>
                                  </p>
                                  {q.type !== 'written' && isWrong && (
                                    <div className="space-y-1 pt-1">
                                      <span className="text-rose-600 dark:text-rose-400 font-medium block">
                                        Correct answer: {q.correctAnswer}
                                      </span>
                                      {q.explanation && (
                                        <p className="text-slate-600 dark:text-slate-400">
                                          {q.explanation}
                                        </p>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    }

                    if (reachedLimit) {
                      return (
                        <div className="p-5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-600 dark:text-slate-300">
                          You have used all {prevAttempts.length} allowed attempt(s) for this assessment.
                        </div>
                      );
                    }

                    return (
                      <form onSubmit={handleExamSubmit} className="space-y-6">
                        {activeExam.questions.map((q, idx) => (
                          <div
                            key={q.id}
                            className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                                {idx + 1}. {q.prompt}
                              </p>
                              <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
                                {q.points} pts
                              </span>
                            </div>

                            {q.type === 'written' ? (
                              <textarea
                                rows={3}
                                value={examAnswers[q.id] || ''}
                                onChange={(e) =>
                                  setExamAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                                }
                                placeholder="Write your response..."
                                className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm"
                              />
                            ) : (
                              <div className="space-y-2">
                                {(q.type === 'tf' ? ['True', 'False'] : q.options).map((opt) => (
                                  <label
                                    key={opt}
                                    className="flex items-center gap-2.5 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 cursor-pointer hover:border-sky-500 text-sm"
                                  >
                                    <input
                                      type="radio"
                                      name={`q_${q.id}`}
                                      value={opt}
                                      checked={examAnswers[q.id] === opt}
                                      onChange={() =>
                                        setExamAnswers((prev) => ({ ...prev, [q.id]: opt }))
                                      }
                                    />
                                    <span>{opt}</span>
                                  </label>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}

                        <button
                          type="submit"
                          disabled={submittingExam}
                          style={{ backgroundColor: siteSettings.accentColor || '#0284c7' }}
                          className="px-6 py-2.5 rounded-xl text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
                        >
                          {submittingExam ? 'Grading...' : 'Submit Assessment'}
                        </button>
                      </form>
                    );
                  })()}
                </>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
