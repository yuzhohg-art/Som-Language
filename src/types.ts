export type DifficultyLevel = 'beginner' | 'intermediate' | 'advanced';
export type UserRole = 'student' | 'admin';
export type VideoType = 'youtube' | 'upload' | 'none';
export type QuestionType = 'mcq' | 'tf' | 'written';

export type SupportedLangCode = 'en' | 'so' | 'ar' | 'zh' | 'ja' | 'fr' | 'es' | 'tr' | 'sw';

export interface LanguageOption {
  code: SupportedLangCode;
  name: string;
  nativeName: string;
  dir: 'ltr' | 'rtl';
}

export const ALL_LANGUAGES: LanguageOption[] = [
  { code: 'en', name: 'English', nativeName: 'English', dir: 'ltr' },
  { code: 'so', name: 'Somali', nativeName: 'Af-Soomaali', dir: 'ltr' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', dir: 'rtl' },
  { code: 'zh', name: 'Chinese', nativeName: '中文', dir: 'ltr' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語', dir: 'ltr' },
  { code: 'fr', name: 'French', nativeName: 'Français', dir: 'ltr' },
  { code: 'es', name: 'Spanish', nativeName: 'Español', dir: 'ltr' },
  { code: 'tr', name: 'Turkish', nativeName: 'Türkçe', dir: 'ltr' },
  { code: 'sw', name: 'Swahili', nativeName: 'Kiswahili', dir: 'ltr' },
];

export const STANDARD_SUBJECTS = [
  'Mathematics',
  'Science',
  'Programming',
  'Languages',
  'Technology',
  'Artificial Intelligence',
  'Business',
  'Engineering',
  'Art and Design',
  'History',
  'Geography',
  'Personal Development',
  'Other subjects',
] as const;

export interface SiteSettings {
  siteName: string;
  tagline: string;
  logoUrl?: string;
  accentColor: string;
  heroTitle: string;
  heroSubtitle: string;
  supportedLanguages: string[];
  features: {
    aiTutorEnabled: boolean;
    communityEnabled: boolean;
    certificatesEnabled: boolean;
    gamificationEnabled: boolean;
  };
  updatedAt?: unknown;
}

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  siteName: 'SOM LANGUAGE',
  tagline: 'Free, accessible global education for every learner, everywhere.',
  logoUrl: '',
  accentColor: '#0284c7',
  heroTitle: 'World-Class Education, Free for Everyone on Earth.',
  heroSubtitle:
    'Learn languages, science, technology, and foundational disciplines with structured video lessons, a multilingual AI Personal Tutor, interactive exams, and QR-verified certificates—always 100% free.',
  supportedLanguages: ['en', 'so', 'ar', 'zh', 'ja', 'fr', 'es', 'tr', 'sw'],
  features: {
    aiTutorEnabled: true,
    communityEnabled: true,
    certificatesEnabled: true,
    gamificationEnabled: true,
  },
};

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string;
  iconName?: string;
  order: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudentLearningProfile {
  preferredName?: string;
  joinReason?: string;
  learningFocus?: string;
  interests: string[];
  learningLevel?: string;
  goals?: string;
  aiSummary?: string;
  completedAt?: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  role: UserRole;
  preferredLanguage: string;
  themePreference: 'light' | 'dark';
  bio?: string;
  points: number;
  level: number;
  streak: number;
  longestStreak: number;
  lastActiveDate?: string;
  dailyGoalMinutes: number;
  badges: string[];
  savedCourseIds: string[];
  suspended: boolean;
  onboardingCompleted?: boolean;
  learningProfile?: StudentLearningProfile;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LeaderboardEntry {
  uid: string;
  displayName: string;
  photoURL?: string;
  points: number;
  level: number;
  streak: number;
  badgesCount: number;
  updatedAt?: unknown;
}

export interface Course {
  id: string;
  title: string;
  slug: string;
  thumbnailUrl?: string;
  description: string;
  category: string;
  language: string;
  difficulty: DifficultyLevel;
  instructorName: string;
  instructorBio?: string;
  duration?: string;
  objectives: string[];
  published: boolean;
  totalLessons: number;
  enrollmentCount: number;
  completionCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Chapter {
  id: string;
  courseId: string;
  title: string;
  description?: string;
  order: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MaterialLink {
  title: string;
  url: string;
}

export interface Lesson {
  id: string;
  courseId: string;
  chapterId: string;
  title: string;
  description?: string;
  order: number;
  videoType: VideoType;
  youtubeUrl?: string;
  youtubeVideoId?: string;
  uploadedVideoUrl?: string;
  thumbnailUrl?: string;
  videoDurationSec?: number;
  contentMarkdown: string;
  pdfMaterials: MaterialLink[];
  resources: MaterialLink[];
  viewCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Enrollment {
  id: string;
  userId: string;
  courseId: string;
  completedLessonIds: string[];
  lastLessonId?: string;
  lastPositionSec: number;
  progressPercent: number;
  completed: boolean;
  completedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExamQuestion {
  id: string;
  type: QuestionType;
  prompt: string;
  options: string[];
  correctAnswer: string;
  points: number;
  explanation?: string;
}

export interface Exam {
  id: string;
  courseId: string;
  title: string;
  description?: string;
  type: 'quiz' | 'final';
  passingScore: number;
  allowRetake: boolean;
  maxAttempts: number;
  timeLimitMinutes: number;
  published: boolean;
  questions: ExamQuestion[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExamSubmission {
  id: string;
  examId: string;
  courseId: string;
  userId: string;
  studentName: string;
  answers: Record<string, string>;
  scorePercent: number;
  passed: boolean;
  status: 'graded' | 'pending_review';
  attemptNumber: number;
  adminFeedback?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Certificate {
  id: string;
  certificateId: string;
  userId: string;
  studentName: string;
  courseId: string;
  courseTitle: string;
  instructorName?: string;
  completionDate: string;
  revoked: boolean;
  createdAt?: unknown;
}

export interface CommunityPost {
  id: string;
  authorId: string;
  authorName: string;
  authorPhoto?: string;
  courseId?: string;
  courseTitle?: string;
  title: string;
  content: string;
  hidden: boolean;
  pinned: boolean;
  replyCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CommunityReply {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorPhoto?: string;
  content: string;
  hidden: boolean;
  createdAt?: unknown;
}

export interface NotificationItem {
  id: string;
  targetUserId: string;
  type: 'announcement' | 'course' | 'lesson' | 'exam' | 'certificate' | 'system';
  title: string;
  message: string;
  link?: string;
  read: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AnalyticsEvent {
  id: string;
  eventType:
    | 'page_view'
    | 'course_view'
    | 'lesson_watch'
    | 'registration'
    | 'exam_submit'
    | 'certificate_issued'
    | 'ai_tutor_query'
    | 'system_error';
  userId?: string;
  courseId?: string;
  lessonId?: string;
  path: string;
  detail?: string;
  dateKey: string;
  createdAt?: unknown;
}

export interface AiTutorLog {
  id: string;
  userId: string;
  userName: string;
  courseId?: string;
  courseTitle?: string;
  lessonTitle?: string;
  language: string;
  mode: string;
  question: string;
  answer: string;
  createdAt?: unknown;
}

export interface UploadedVideo {
  id: string;
  title: string;
  fileName: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  durationSec?: number;
  status: 'ready' | 'processing';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PosterAsset {
  id: string;
  title: string;
  description?: string;
  targetType: 'course' | 'lesson' | 'general';
  courseId?: string;
  lessonId?: string;
  fileName: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AppView =
  | 'home'
  | 'courses'
  | 'course_viewer'
  | 'community'
  | 'verify'
  | 'auth'
  | 'onboarding'
  | 'student_dashboard'
  | 'admin_dashboard';
