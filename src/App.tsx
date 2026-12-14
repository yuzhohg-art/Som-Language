import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer } from './components/Footer';
import { Navbar } from './components/Navbar';
import { AppProvider, useApp } from './contexts/AppContext';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AuthPage } from './pages/AuthPage';
import { CommunityPage } from './pages/CommunityPage';
import { CourseViewerPage } from './pages/CourseViewerPage';
import { CoursesCatalogPage } from './pages/CoursesCatalogPage';
import { HomePage } from './pages/HomePage';
import { OnboardingPage } from './pages/OnboardingPage';
import { StudentDashboardPage } from './pages/StudentDashboardPage';
import { VerifyCertificatePage } from './pages/VerifyCertificatePage';

function AppShell() {
  const { authReady, view, isAdmin, profile, siteSettings, dir, setView } = useApp();

  const renderPage = () => {
    if (
      !authReady &&
      (view === 'student_dashboard' || view === 'admin_dashboard' || view === 'onboarding')
    ) {
      return (
        <div className="min-h-[65vh] flex items-center justify-center px-4">
          <div className="flex flex-col items-center gap-3 text-center">
            <div className="w-8 h-8 border-2 border-sky-600 border-t-transparent rounded-full animate-spin" />
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Loading {siteSettings.siteName}...
            </p>
          </div>
        </div>
      );
    }

    switch (view) {
      case 'home':
        return <HomePage />;
      case 'courses':
        return <CoursesCatalogPage />;
      case 'course_viewer':
        return <CourseViewerPage />;
      case 'community':
        return siteSettings.features.communityEnabled ? <CommunityPage /> : <HomePage />;
      case 'verify':
        return siteSettings.features.certificatesEnabled ? <VerifyCertificatePage /> : <HomePage />;
      case 'auth':
        return <AuthPage />;
      case 'onboarding':
        if (!profile) return <AuthPage />;
        if (isAdmin) return <AdminDashboardPage />;
        return <OnboardingPage />;
      case 'student_dashboard':
        if (!profile) return <AuthPage />;
        if (!isAdmin && profile.onboardingCompleted === false) return <OnboardingPage />;
        return <StudentDashboardPage />;
      case 'admin_dashboard':
        if (!isAdmin) {
          return (
            <div className="max-w-lg mx-auto my-20 p-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl text-center space-y-4">
              <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                Restricted Area
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Only the designated Super Administrator account may access the Admin Dashboard.
              </p>
              <button
                onClick={() => setView('home')}
                className="px-4 py-2 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors"
              >
                Return Home
              </button>
            </div>
          );
        }
        return <AdminDashboardPage />;
      default:
        return <HomePage />;
    }
  };

  return (
    <div
      dir={dir}
      className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors"
    >
      <Navbar />
      <main className="flex-1">{renderPage()}</main>
      {view !== 'onboarding' && <Footer />}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <AppShell />
      </AppProvider>
    </ErrorBoundary>
  );
}
