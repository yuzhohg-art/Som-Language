import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, AlertTriangle, Server } from 'lucide-react';
import { AnalyticsEvent, Course, Enrollment, UserProfile } from '../../types';

interface AdminAnalyticsPanelProps {
  events: AnalyticsEvent[];
  users: UserProfile[];
  courses: Course[];
  enrollments: Enrollment[];
}

interface HealthData {
  status: string;
  uptimeSeconds: number;
  geminiConfigured: boolean;
  firebaseConfigured: boolean;
  mediaFilesCount: number;
  totalStorageBytes: number;
  timestamp: string;
}

export function AdminAnalyticsPanel({
  events,
  users,
  courses,
  enrollments,
}: AdminAnalyticsPanelProps) {
  const [health, setHealth] = useState<HealthData | null>(null);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then(setHealth)
      .catch(() => setHealth(null));
  }, []);

  const totalVisitors = events.filter((e) => e.eventType === 'page_view').length;
  const lessonWatches = events.filter((e) => e.eventType === 'lesson_watch').length;
  const aiQueries = events.filter((e) => e.eventType === 'ai_tutor_query').length;
  const systemErrors = events.filter((e) => e.eventType === 'system_error');
  const todayKey = new Date().toISOString().slice(0, 10);
  const monthKey = new Date().toISOString().slice(0, 7);

  const dailyRegistrations = events.filter(
    (e) => e.eventType === 'registration' && e.dateKey === todayKey
  ).length;
  const monthlyRegistrations = events.filter(
    (e) => e.eventType === 'registration' && e.dateKey.startsWith(monthKey)
  ).length;

  const activeStudents = users.filter((u) => u.lastActiveDate === todayKey).length;
  const completedCount = enrollments.filter((e) => e.completed).length;
  const completionRate =
    enrollments.length > 0 ? Math.round((completedCount / enrollments.length) * 100) : 0;

  // Daily activity chart grouped by dateKey
  const byDayMap = new Map<string, { date: string; views: number; watches: number; registrations: number }>();
  for (const ev of events) {
    const entry = byDayMap.get(ev.dateKey) || {
      date: ev.dateKey,
      views: 0,
      watches: 0,
      registrations: 0,
    };
    if (ev.eventType === 'page_view') entry.views += 1;
    if (ev.eventType === 'lesson_watch') entry.watches += 1;
    if (ev.eventType === 'registration') entry.registrations += 1;
    byDayMap.set(ev.dateKey, entry);
  }
  const dailyChartData = Array.from(byDayMap.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  );

  // Popular Courses chart
  const popularCourses = [...courses]
    .sort((a, b) => b.enrollmentCount - a.enrollmentCount)
    .slice(0, 8)
    .map((c) => ({
      name: c.title.length > 22 ? `${c.title.slice(0, 22)}...` : c.title,
      enrollments: c.enrollmentCount,
      completions: c.completionCount,
    }));

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            WEBSITE ANALYTICS
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Real-time platform activity, learner engagement, and backend health metrics.
          </p>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500">Total Page Views</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {totalVisitors}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500">Active Students Today</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {activeStudents} / {users.length}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500">Registrations (Day / Month)</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {dailyRegistrations} / {monthlyRegistrations}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500">Completion Rate</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {completionRate}%
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500">Lesson Watches</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {lessonWatches}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500">AI Tutor Queries</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {aiQueries}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500">Enrollments</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {enrollments.length}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500">Error Events</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {systemErrors.length}
          </p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-sky-600" />
            <span>Daily Traffic & Learning Activity</span>
          </h3>
          {dailyChartData.length === 0 ? (
            <p className="text-xs text-slate-500 py-10 text-center">
              No analytics activity recorded yet.
            </p>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="views" name="Page Views" fill="#0284c7" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="watches" name="Lesson Watches" fill="#059669" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="registrations" name="Registrations" fill="#d97706" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Popular Courses & Completions
          </h3>
          {popularCourses.length === 0 ? (
            <p className="text-xs text-slate-500 py-10 text-center">
              Publish courses to compare enrollment and completion performance.
            </p>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={popularCourses}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.2} />
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="enrollments" name="Enrollments" fill="#0284c7" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="completions" name="Completions" fill="#059669" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* System Health & Error Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Server className="w-4 h-4 text-emerald-600" />
            <span>System Health</span>
          </h3>
          {health ? (
            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-slate-500">Backend Status</dt>
                <dd className="font-semibold text-emerald-600 uppercase">{health.status}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Server Uptime</dt>
                <dd className="font-mono tabular-nums font-semibold">{health.uptimeSeconds}s</dd>
              </div>
              <div>
                <dt className="text-slate-500">AI Tutor Service</dt>
                <dd className="font-semibold">
                  {health.geminiConfigured ? 'Configured (Ready)' : 'GEMINI_API_KEY Not Set'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Stored Media Files</dt>
                <dd className="font-mono tabular-nums font-semibold">
                  {health.mediaFilesCount} files ({(health.totalStorageBytes / (1024 * 1024)).toFixed(2)} MB)
                </dd>
              </div>
            </dl>
          ) : (
            <p className="text-xs text-slate-500">Checking backend diagnostics...</p>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <span>Recent Technical Activity & Errors</span>
          </h3>
          {systemErrors.length === 0 ? (
            <p className="text-xs text-slate-500">Zero technical errors logged.</p>
          ) : (
            <div className="space-y-2 max-h-48 overflow-y-auto text-xs">
              {systemErrors.slice(0, 15).map((err) => (
                <div key={err.id} className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300">
                  <span className="font-mono">{err.dateKey}</span> · {err.path}: {err.detail}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
