import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  increment,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import {
  AiTutorLog,
  AnalyticsEvent,
  Category,
  Certificate,
  Chapter,
  CommunityPost,
  CommunityReply,
  Course,
  DEFAULT_SITE_SETTINGS,
  Enrollment,
  Exam,
  ExamSubmission,
  LeaderboardEntry,
  Lesson,
  NotificationItem,
  PosterAsset,
  SiteSettings,
  UploadedVideo,
  UserProfile,
} from '../types';
import { db, handleFirestoreError, isSuperAdminEmail, OperationType } from './firebase';

export function toMillis(ts: unknown): number {
  if (!ts) return 0;
  if (ts instanceof Date) return ts.getTime();
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (typeof ts === 'object' && ts !== null && 'seconds' in ts) {
    return Number((ts as { seconds: number }).seconds) * 1000;
  }
  return 0;
}

export function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || `item-${Date.now()}`
  );
}

export function getTodayDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function generateCertificateId(): string {
  const year = new Date().getFullYear();
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `SOM-${year}-${suffix}`;
}

export const BADGE_CATALOG: Record<string, { label: string; description: string }> = {
  first_lesson: {
    label: 'First Step',
    description: 'Completed your first lesson on SOM LANGUAGE.',
  },
  course_graduate: {
    label: 'Course Graduate',
    description: 'Completed an entire course and earned a free certificate.',
  },
  exam_ace: {
    label: 'Assessment Ace',
    description: 'Passed a course quiz or final examination.',
  },
  community_helper: {
    label: 'Community Voice',
    description: 'Shared knowledge or asked a question in the Learning Community.',
  },
  streak_7: {
    label: '7-Day Dedication',
    description: 'Maintained a 7-day learning streak.',
  },
};

// =========================================================
// Site Settings
// =========================================================
export async function fetchSiteSettings(): Promise<SiteSettings> {
  const path = 'site_settings/global';
  try {
    const snap = await getDoc(doc(db, 'site_settings', 'global'));
    if (!snap.exists()) return DEFAULT_SITE_SETTINGS;
    return { ...DEFAULT_SITE_SETTINGS, ...(snap.data() as Partial<SiteSettings>) };
  } catch (err) {
    // Public read may fail only if rules block; fallback safely
    console.warn('Using default site settings:', err);
    return DEFAULT_SITE_SETTINGS;
  }
}

export async function saveSiteSettings(settings: SiteSettings): Promise<void> {
  const path = 'site_settings/global';
  try {
    await setDoc(doc(db, 'site_settings', 'global'), {
      siteName: settings.siteName.slice(0, 100),
      tagline: settings.tagline.slice(0, 240),
      logoUrl: (settings.logoUrl || '').slice(0, 2000),
      accentColor: settings.accentColor.slice(0, 30),
      heroTitle: settings.heroTitle.slice(0, 200),
      heroSubtitle: settings.heroSubtitle.slice(0, 500),
      supportedLanguages: settings.supportedLanguages.slice(0, 20),
      features: {
        aiTutorEnabled: Boolean(settings.features.aiTutorEnabled),
        communityEnabled: Boolean(settings.features.communityEnabled),
        certificatesEnabled: Boolean(settings.features.certificatesEnabled),
        gamificationEnabled: Boolean(settings.features.gamificationEnabled),
      },
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// =========================================================
// Categories
// =========================================================
export async function fetchCategories(): Promise<Category[]> {
  const path = 'categories';
  try {
    const q = query(collection(db, 'categories'), orderBy('order', 'asc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Category, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createCategory(data: {
  name: string;
  description?: string;
  iconName?: string;
  order: number;
}): Promise<string> {
  const path = 'categories';
  try {
    const slug = slugify(data.name);
    const ref = await addDoc(collection(db, 'categories'), {
      name: data.name.trim().slice(0, 80),
      slug,
      description: (data.description || '').trim().slice(0, 300),
      iconName: (data.iconName || 'BookOpen').slice(0, 50),
      order: data.order,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateCategory(
  categoryId: string,
  data: { name: string; description?: string; order: number }
): Promise<void> {
  const path = `categories/${categoryId}`;
  try {
    await updateDoc(doc(db, 'categories', categoryId), {
      name: data.name.trim().slice(0, 80),
      slug: slugify(data.name),
      description: (data.description || '').trim().slice(0, 300),
      order: data.order,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCategory(categoryId: string): Promise<void> {
  const path = `categories/${categoryId}`;
  try {
    await deleteDoc(doc(db, 'categories', categoryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// =========================================================
// Users & Profiles
// =========================================================
const inFlightEnsureProfile = new Map<string, Promise<UserProfile>>();

export async function ensureUserProfile(firebaseUser: User, preferredLanguage = 'en'): Promise<UserProfile> {
  const existingPromise = inFlightEnsureProfile.get(firebaseUser.uid);
  if (existingPromise) {
    return existingPromise;
  }

  const task = (async (): Promise<UserProfile> => {
    const path = `users/${firebaseUser.uid}`;
    try {
      const userRef = doc(db, 'users', firebaseUser.uid);
      const snap = await getDoc(userRef);
      const isAdmin = isSuperAdminEmail(firebaseUser.email, firebaseUser.emailVerified);

      if (snap.exists()) {
        const existing = snap.data() as UserProfile;
        return {
          ...existing,
          role: isAdmin ? 'admin' : 'student',
          onboardingCompleted: isAdmin ? true : existing.onboardingCompleted !== false,
        };
      }

      const safeDisplayName = (firebaseUser.displayName?.trim() || 'SOM Learner').slice(0, 120);
      const newProfile: Record<string, unknown> = {
        uid: firebaseUser.uid,
        email: (firebaseUser.email || '').slice(0, 320),
        displayName: safeDisplayName,
        photoURL: (firebaseUser.photoURL || '').slice(0, 2000),
        role: isAdmin ? 'admin' : 'student',
        preferredLanguage: (preferredLanguage || 'en').slice(0, 16),
        themePreference: 'light',
        bio: '',
        points: 0,
        level: 1,
        streak: 1,
        longestStreak: 1,
        lastActiveDate: getTodayDateKey(),
        dailyGoalMinutes: 30,
        badges: [],
        savedCourseIds: [],
        suspended: false,
        onboardingCompleted: isAdmin ? true : false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      try {
        await setDoc(userRef, newProfile);
      } catch (writeErr) {
        const retrySnap = await getDoc(userRef).catch(() => null);
        if (retrySnap && retrySnap.exists()) {
          const existing = retrySnap.data() as UserProfile;
          return {
            ...existing,
            role: isAdmin ? 'admin' : 'student',
            onboardingCompleted: isAdmin ? true : existing.onboardingCompleted !== false,
          };
        }
        throw writeErr;
      }

      // Log registration analytics
      await logAnalyticsEvent('registration', '/auth', {
        userId: firebaseUser.uid,
        detail: 'Google Sign-In registration',
      });

      return {
        ...(newProfile as unknown as UserProfile),
        createdAt: new Date(),
        updatedAt: new Date(),
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  })();

  inFlightEnsureProfile.set(firebaseUser.uid, task);
  try {
    return await task;
  } finally {
    inFlightEnsureProfile.delete(firebaseUser.uid);
  }
}

export async function fetchAllUsers(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const q = query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(250));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function updateOwnUserProfile(
  uid: string,
  updates: Partial<
    Pick<
      UserProfile,
      | 'displayName'
      | 'preferredLanguage'
      | 'themePreference'
      | 'bio'
      | 'dailyGoalMinutes'
      | 'savedCourseIds'
      | 'onboardingCompleted'
      | 'learningProfile'
    >
  >
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.displayName !== undefined) {
      const cleanName = updates.displayName.trim();
      if (cleanName) payload.displayName = cleanName.slice(0, 120);
    }
    if (updates.preferredLanguage !== undefined)
      payload.preferredLanguage = updates.preferredLanguage.slice(0, 16);
    if (updates.themePreference !== undefined) payload.themePreference = updates.themePreference;
    if (updates.bio !== undefined) payload.bio = updates.bio.slice(0, 500);
    if (updates.dailyGoalMinutes !== undefined)
      payload.dailyGoalMinutes = Math.min(600, Math.max(5, updates.dailyGoalMinutes));
    if (updates.savedCourseIds !== undefined)
      payload.savedCourseIds = updates.savedCourseIds.slice(0, 200);
    if (updates.onboardingCompleted !== undefined)
      payload.onboardingCompleted = Boolean(updates.onboardingCompleted);
    if (updates.learningProfile !== undefined) {
      const lp = updates.learningProfile;
      const sanitizedInterests = Array.isArray(lp.interests)
        ? lp.interests.map((s) => String(s).trim().slice(0, 80)).filter(Boolean).slice(0, 20)
        : [];
      payload.learningProfile = {
        preferredName: (lp.preferredName || '').trim().slice(0, 120),
        joinReason: (lp.joinReason || '').trim().slice(0, 300),
        learningFocus: (lp.learningFocus || '').trim().slice(0, 300),
        interests: sanitizedInterests,
        learningLevel: (lp.learningLevel || '').trim().slice(0, 40),
        goals: (lp.goals || '').trim().slice(0, 500),
        aiSummary: (lp.aiSummary || '').trim().slice(0, 1000),
        completedAt: (lp.completedAt || new Date().toISOString()).slice(0, 64),
      };
    }

    await updateDoc(doc(db, 'users', uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminUpdateUser(
  uid: string,
  updates: { suspended?: boolean; points?: number }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.suspended !== undefined) payload.suspended = updates.suspended;
    if (updates.points !== undefined) {
      payload.points = Math.max(0, updates.points);
      payload.level = Math.floor(Math.max(0, updates.points) / 100) + 1;
    }
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function awardStudentProgress(
  profile: UserProfile,
  pointsEarned: number,
  newBadgeId?: string
): Promise<UserProfile> {
  const path = `users/${profile.uid}`;
  try {
    const today = getTodayDateKey();
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);

    let nextStreak = profile.streak || 0;
    if (profile.lastActiveDate !== today) {
      if (profile.lastActiveDate === yesterday) {
        nextStreak += 1;
      } else {
        nextStreak = 1;
      }
    }
    const nextLongest = Math.max(profile.longestStreak || 0, nextStreak);
    const nextPoints = (profile.points || 0) + pointsEarned;
    const nextLevel = Math.floor(nextPoints / 100) + 1;

    const badgesSet = new Set(profile.badges || []);
    if (newBadgeId) badgesSet.add(newBadgeId);
    if (nextStreak >= 7) badgesSet.add('streak_7');
    const nextBadges = Array.from(badgesSet).slice(0, 100);

    await updateDoc(doc(db, 'users', profile.uid), {
      points: nextPoints,
      level: nextLevel,
      streak: nextStreak,
      longestStreak: nextLongest,
      lastActiveDate: today,
      badges: nextBadges,
      updatedAt: serverTimestamp(),
    });

    // Update public leaderboard entry without PII
    const safeDisplayName = (profile.displayName?.trim() || 'SOM Learner').slice(0, 120);
    await setDoc(doc(db, 'leaderboard_public', profile.uid), {
      uid: profile.uid,
      displayName: safeDisplayName,
      photoURL: (profile.photoURL || '').slice(0, 2000),
      points: nextPoints,
      level: nextLevel,
      streak: nextStreak,
      badgesCount: nextBadges.length,
      updatedAt: serverTimestamp(),
    });

    return {
      ...profile,
      points: nextPoints,
      level: nextLevel,
      streak: nextStreak,
      longestStreak: nextLongest,
      lastActiveDate: today,
      badges: nextBadges,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchLeaderboard(): Promise<LeaderboardEntry[]> {
  const path = 'leaderboard_public';
  try {
    const q = query(collection(db, 'leaderboard_public'), orderBy('points', 'desc'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as LeaderboardEntry);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

// =========================================================
// Courses, Chapters & Lessons
// =========================================================
export async function fetchPublishedCourses(): Promise<Course[]> {
  const path = 'courses';
  try {
    const q = query(
      collection(db, 'courses'),
      where('published', '==', true),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Course, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchAllCoursesAdmin(): Promise<Course[]> {
  const path = 'courses';
  try {
    const q = query(collection(db, 'courses'), orderBy('createdAt', 'desc'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Course, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchCourseById(courseId: string): Promise<Course | null> {
  const path = `courses/${courseId}`;
  try {
    const snap = await getDoc(doc(db, 'courses', courseId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<Course, 'id'>) };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function createCourse(
  data: Omit<Course, 'id' | 'slug' | 'totalLessons' | 'enrollmentCount' | 'completionCount' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const path = 'courses';
  try {
    const ref = await addDoc(collection(db, 'courses'), {
      title: data.title.trim().slice(0, 160),
      slug: slugify(data.title),
      thumbnailUrl: (data.thumbnailUrl || '').slice(0, 2000),
      description: data.description.trim().slice(0, 4000),
      category: data.category.trim().slice(0, 80),
      language: data.language.trim().slice(0, 40),
      difficulty: data.difficulty,
      instructorName: data.instructorName.trim().slice(0, 120),
      instructorBio: (data.instructorBio || '').trim().slice(0, 1000),
      duration: (data.duration || '').trim().slice(0, 60),
      objectives: data.objectives.map((o) => o.trim().slice(0, 300)).filter(Boolean).slice(0, 30),
      published: Boolean(data.published),
      totalLessons: 0,
      enrollmentCount: 0,
      completionCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (data.published) {
      await createNotification({
        targetUserId: 'ALL',
        type: 'course',
        title: `New Free Course: ${data.title.trim().slice(0, 100)}`,
        message: `${data.category} · Taught in ${data.language} by ${data.instructorName}. Start learning for free today.`,
        link: `course:${ref.id}`,
      });
    }
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateCourse(
  courseId: string,
  data: Partial<Omit<Course, 'id' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  const path = `courses/${courseId}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (data.title !== undefined) {
      payload.title = data.title.trim().slice(0, 160);
      payload.slug = slugify(data.title);
    }
    if (data.thumbnailUrl !== undefined) payload.thumbnailUrl = data.thumbnailUrl.slice(0, 2000);
    if (data.description !== undefined) payload.description = data.description.trim().slice(0, 4000);
    if (data.category !== undefined) payload.category = data.category.trim().slice(0, 80);
    if (data.language !== undefined) payload.language = data.language.trim().slice(0, 40);
    if (data.difficulty !== undefined) payload.difficulty = data.difficulty;
    if (data.instructorName !== undefined) payload.instructorName = data.instructorName.trim().slice(0, 120);
    if (data.instructorBio !== undefined) payload.instructorBio = data.instructorBio.trim().slice(0, 1000);
    if (data.duration !== undefined) payload.duration = data.duration.trim().slice(0, 60);
    if (data.objectives !== undefined)
      payload.objectives = data.objectives.map((o) => o.trim().slice(0, 300)).filter(Boolean).slice(0, 30);
    if (data.published !== undefined) payload.published = Boolean(data.published);
    if (data.totalLessons !== undefined) payload.totalLessons = Math.max(0, data.totalLessons);

    await updateDoc(doc(db, 'courses', courseId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCourse(courseId: string): Promise<void> {
  const path = `courses/${courseId}`;
  try {
    // Delete chapters and lessons first
    const chapters = await fetchChapters(courseId);
    const lessons = await fetchLessons(courseId);
    for (const l of lessons) {
      await deleteDoc(doc(db, 'courses', courseId, 'lessons', l.id));
    }
    for (const c of chapters) {
      await deleteDoc(doc(db, 'courses', courseId, 'chapters', c.id));
    }
    await deleteDoc(doc(db, 'courses', courseId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchChapters(courseId: string): Promise<Chapter[]> {
  const path = `courses/${courseId}/chapters`;
  try {
    const q = query(collection(db, 'courses', courseId, 'chapters'), orderBy('order', 'asc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Chapter, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createChapter(
  courseId: string,
  data: { title: string; description?: string; order: number }
): Promise<string> {
  const path = `courses/${courseId}/chapters`;
  try {
    const ref = await addDoc(collection(db, 'courses', courseId, 'chapters'), {
      courseId,
      title: data.title.trim().slice(0, 160),
      description: (data.description || '').trim().slice(0, 1000),
      order: data.order,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteChapter(courseId: string, chapterId: string): Promise<void> {
  const path = `courses/${courseId}/chapters/${chapterId}`;
  try {
    await deleteDoc(doc(db, 'courses', courseId, 'chapters', chapterId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchLessons(courseId: string): Promise<Lesson[]> {
  const path = `courses/${courseId}/lessons`;
  try {
    const q = query(collection(db, 'courses', courseId, 'lessons'), orderBy('order', 'asc'), limit(300));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Lesson, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createLesson(
  courseId: string,
  data: Omit<Lesson, 'id' | 'courseId' | 'viewCount' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const path = `courses/${courseId}/lessons`;
  try {
    const ref = await addDoc(collection(db, 'courses', courseId, 'lessons'), {
      courseId,
      chapterId: data.chapterId,
      title: data.title.trim().slice(0, 160),
      description: (data.description || '').trim().slice(0, 2000),
      order: data.order,
      videoType: data.videoType,
      youtubeUrl: (data.youtubeUrl || '').slice(0, 500),
      youtubeVideoId: (data.youtubeVideoId || '').slice(0, 40),
      uploadedVideoUrl: (data.uploadedVideoUrl || '').slice(0, 2000),
      thumbnailUrl: (data.thumbnailUrl || '').slice(0, 2000),
      videoDurationSec: data.videoDurationSec || 0,
      contentMarkdown: (data.contentMarkdown || '').slice(0, 20000),
      pdfMaterials: (data.pdfMaterials || []).slice(0, 20),
      resources: (data.resources || []).slice(0, 20),
      viewCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const lessonsSnap = await getDocs(collection(db, 'courses', courseId, 'lessons'));
    await updateDoc(doc(db, 'courses', courseId), {
      totalLessons: lessonsSnap.size,
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateLesson(
  courseId: string,
  lessonId: string,
  data: Partial<Omit<Lesson, 'id' | 'courseId' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  const path = `courses/${courseId}/lessons/${lessonId}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (data.chapterId !== undefined) payload.chapterId = data.chapterId;
    if (data.title !== undefined) payload.title = data.title.trim().slice(0, 160);
    if (data.description !== undefined) payload.description = data.description.trim().slice(0, 2000);
    if (data.order !== undefined) payload.order = data.order;
    if (data.videoType !== undefined) payload.videoType = data.videoType;
    if (data.youtubeUrl !== undefined) payload.youtubeUrl = data.youtubeUrl.slice(0, 500);
    if (data.youtubeVideoId !== undefined) payload.youtubeVideoId = data.youtubeVideoId.slice(0, 40);
    if (data.uploadedVideoUrl !== undefined) payload.uploadedVideoUrl = data.uploadedVideoUrl.slice(0, 2000);
    if (data.thumbnailUrl !== undefined) payload.thumbnailUrl = data.thumbnailUrl.slice(0, 2000);
    if (data.videoDurationSec !== undefined) payload.videoDurationSec = data.videoDurationSec;
    if (data.contentMarkdown !== undefined) payload.contentMarkdown = data.contentMarkdown.slice(0, 20000);
    if (data.pdfMaterials !== undefined) payload.pdfMaterials = data.pdfMaterials.slice(0, 20);
    if (data.resources !== undefined) payload.resources = data.resources.slice(0, 20);

    await updateDoc(doc(db, 'courses', courseId, 'lessons', lessonId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteLesson(courseId: string, lessonId: string): Promise<void> {
  const path = `courses/${courseId}/lessons/${lessonId}`;
  try {
    await deleteDoc(doc(db, 'courses', courseId, 'lessons', lessonId));
    const lessonsSnap = await getDocs(collection(db, 'courses', courseId, 'lessons'));
    await updateDoc(doc(db, 'courses', courseId), {
      totalLessons: lessonsSnap.size,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function recordLessonView(courseId: string, lessonId: string, userId?: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'courses', courseId, 'lessons', lessonId), {
      viewCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await logAnalyticsEvent('lesson_watch', `/courses/${courseId}/lessons/${lessonId}`, {
      userId,
      courseId,
      lessonId,
    });
  } catch {
    // Non-blocking analytics update
  }
}

// =========================================================
// Enrollments & Progress
// =========================================================
export async function fetchStudentEnrollments(userId: string): Promise<Enrollment[]> {
  const path = 'enrollments';
  try {
    const q = query(
      collection(db, 'enrollments'),
      where('userId', '==', userId),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Enrollment, 'id'>) }))
      .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchAllEnrollmentsAdmin(): Promise<Enrollment[]> {
  const path = 'enrollments';
  try {
    const q = query(collection(db, 'enrollments'), orderBy('updatedAt', 'desc'), limit(500));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Enrollment, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function enrollInCourse(userId: string, courseId: string): Promise<Enrollment> {
  const enrollmentId = `${userId}_${courseId}`;
  const path = `enrollments/${enrollmentId}`;
  try {
    const ref = doc(db, 'enrollments', enrollmentId);
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      return { id: existingSnap.id, ...(existingSnap.data() as Omit<Enrollment, 'id'>) };
    }

    const payload = {
      userId,
      courseId,
      completedLessonIds: [] as string[],
      lastLessonId: '',
      lastPositionSec: 0,
      progressPercent: 0,
      completed: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(ref, payload);
    } catch (writeErr) {
      const retrySnap = await getDoc(ref).catch(() => null);
      if (retrySnap && retrySnap.exists()) {
        return { id: retrySnap.id, ...(retrySnap.data() as Omit<Enrollment, 'id'>) };
      }
      throw writeErr;
    }

    await updateDoc(doc(db, 'courses', courseId), {
      enrollmentCount: increment(1),
      updatedAt: serverTimestamp(),
    }).catch(() => {});

    return {
      id: enrollmentId,
      userId,
      courseId,
      completedLessonIds: [],
      lastLessonId: '',
      lastPositionSec: 0,
      progressPercent: 0,
      completed: false,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateEnrollmentProgress(
  enrollment: Enrollment,
  updates: {
    completedLessonIds?: string[];
    lastLessonId?: string;
    lastPositionSec?: number;
    totalLessons: number;
  }
): Promise<Enrollment> {
  const path = `enrollments/${enrollment.id}`;
  try {
    const completedIds = updates.completedLessonIds ?? enrollment.completedLessonIds;
    const total = Math.max(1, updates.totalLessons);
    const progressPercent = Math.min(100, Math.round((completedIds.length / total) * 100));
    const newlyCompleted = !enrollment.completed && progressPercent >= 100;
    const completed = enrollment.completed || progressPercent >= 100;
    const completedAt = newlyCompleted
      ? new Date().toISOString().slice(0, 10)
      : enrollment.completedAt;

    const payload: Record<string, unknown> = {
      completedLessonIds: completedIds.slice(0, 500),
      lastLessonId: (updates.lastLessonId ?? enrollment.lastLessonId ?? '').slice(0, 128),
      lastPositionSec: Math.max(0, Math.floor(updates.lastPositionSec ?? enrollment.lastPositionSec ?? 0)),
      progressPercent,
      completed,
      updatedAt: serverTimestamp(),
    };
    if (completedAt) payload.completedAt = completedAt;

    await updateDoc(doc(db, 'enrollments', enrollment.id), payload);

    if (newlyCompleted) {
      await updateDoc(doc(db, 'courses', enrollment.courseId), {
        completionCount: increment(1),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }

    return {
      ...enrollment,
      completedLessonIds: completedIds,
      lastLessonId: (updates.lastLessonId ?? enrollment.lastLessonId) || '',
      lastPositionSec: Math.max(0, Math.floor(updates.lastPositionSec ?? enrollment.lastPositionSec ?? 0)),
      progressPercent,
      completed,
      completedAt,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// =========================================================
// Exams & Submissions
// =========================================================
export async function fetchCourseExams(courseId: string, includeUnpublished = false): Promise<Exam[]> {
  const path = 'exams';
  try {
    const constraints = includeUnpublished
      ? [where('courseId', '==', courseId), limit(50)]
      : [where('courseId', '==', courseId), where('published', '==', true), limit(50)];
    const q = query(collection(db, 'exams'), ...constraints);
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Exam, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchAllExamsAdmin(): Promise<Exam[]> {
  const path = 'exams';
  try {
    const q = query(collection(db, 'exams'), orderBy('createdAt', 'desc'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Exam, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createExam(data: Omit<Exam, 'id' | 'createdAt' | 'updatedAt'>): Promise<string> {
  const path = 'exams';
  try {
    const ref = await addDoc(collection(db, 'exams'), {
      courseId: data.courseId,
      title: data.title.trim().slice(0, 160),
      description: (data.description || '').trim().slice(0, 1000),
      type: data.type,
      passingScore: Math.min(100, Math.max(0, data.passingScore)),
      allowRetake: Boolean(data.allowRetake),
      maxAttempts: Math.min(100, Math.max(1, data.maxAttempts)),
      timeLimitMinutes: Math.min(600, Math.max(0, data.timeLimitMinutes)),
      published: Boolean(data.published),
      questions: data.questions.slice(0, 100),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateExam(
  examId: string,
  data: Partial<Omit<Exam, 'id' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  const path = `exams/${examId}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (data.title !== undefined) payload.title = data.title.trim().slice(0, 160);
    if (data.description !== undefined) payload.description = data.description.trim().slice(0, 1000);
    if (data.type !== undefined) payload.type = data.type;
    if (data.passingScore !== undefined) payload.passingScore = Math.min(100, Math.max(0, data.passingScore));
    if (data.allowRetake !== undefined) payload.allowRetake = Boolean(data.allowRetake);
    if (data.maxAttempts !== undefined) payload.maxAttempts = Math.min(100, Math.max(1, data.maxAttempts));
    if (data.timeLimitMinutes !== undefined)
      payload.timeLimitMinutes = Math.min(600, Math.max(0, data.timeLimitMinutes));
    if (data.published !== undefined) payload.published = Boolean(data.published);
    if (data.questions !== undefined) payload.questions = data.questions.slice(0, 100);

    await updateDoc(doc(db, 'exams', examId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteExam(examId: string): Promise<void> {
  const path = `exams/${examId}`;
  try {
    await deleteDoc(doc(db, 'exams', examId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchStudentExamSubmissions(userId: string): Promise<ExamSubmission[]> {
  const path = 'exam_submissions';
  try {
    const q = query(
      collection(db, 'exam_submissions'),
      where('userId', '==', userId),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ExamSubmission, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchAllExamSubmissionsAdmin(): Promise<ExamSubmission[]> {
  const path = 'exam_submissions';
  try {
    const q = query(collection(db, 'exam_submissions'), orderBy('createdAt', 'desc'), limit(250));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ExamSubmission, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function submitExamAttempt(params: {
  exam: Exam;
  userId: string;
  studentName: string;
  answers: Record<string, string>;
  attemptNumber: number;
}): Promise<ExamSubmission> {
  const path = 'exam_submissions';
  try {
    const { exam, userId, studentName, answers, attemptNumber } = params;
    let totalPoints = 0;
    let earnedPoints = 0;
    let hasWritten = false;

    for (const q of exam.questions) {
      totalPoints += q.points || 1;
      const ans = (answers[q.id] || '').trim();
      if (q.type === 'written') {
        hasWritten = true;
      } else {
        if (ans.toLowerCase() === (q.correctAnswer || '').trim().toLowerCase()) {
          earnedPoints += q.points || 1;
        }
      }
    }

    const scorePercent = totalPoints > 0 ? Math.round((earnedPoints / totalPoints) * 100) : 0;
    const status = hasWritten ? 'pending_review' : 'graded';
    const passed = !hasWritten && scorePercent >= exam.passingScore;

    const payload = {
      examId: exam.id,
      courseId: exam.courseId,
      userId,
      studentName: (studentName.trim() || 'SOM Learner').slice(0, 120),
      answers,
      scorePercent,
      passed,
      status,
      attemptNumber,
      adminFeedback: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const ref = await addDoc(collection(db, 'exam_submissions'), payload);

    await logAnalyticsEvent('exam_submit', `/courses/${exam.courseId}/exams/${exam.id}`, {
      userId,
      courseId: exam.courseId,
      detail: `${exam.title}: ${scorePercent}% (${status})`,
    });

    await createNotification({
      targetUserId: userId,
      type: 'exam',
      title: `Exam Submitted: ${exam.title}`,
      message:
        status === 'pending_review'
          ? `Your written responses are pending instructor review. Auto-graded portion: ${scorePercent}%.`
          : passed
            ? `Congratulations! You passed with ${scorePercent}% (Passing threshold: ${exam.passingScore}%).`
            : `Score: ${scorePercent}%. Passing threshold is ${exam.passingScore}%.`,
      link: `course:${exam.courseId}`,
    });

    return {
      id: ref.id,
      ...payload,
      status,
      passed,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function adminGradeSubmission(
  submissionId: string,
  userId: string,
  examTitle: string,
  scorePercent: number,
  passed: boolean,
  adminFeedback: string
): Promise<void> {
  const path = `exam_submissions/${submissionId}`;
  try {
    await updateDoc(doc(db, 'exam_submissions', submissionId), {
      scorePercent: Math.min(100, Math.max(0, scorePercent)),
      passed,
      status: 'graded',
      adminFeedback: adminFeedback.slice(0, 2000),
      updatedAt: serverTimestamp(),
    });

    await createNotification({
      targetUserId: userId,
      type: 'exam',
      title: `Exam Graded: ${examTitle}`,
      message: `Final score: ${scorePercent}% (${passed ? 'Passed' : 'Not Passed'}). ${adminFeedback ? `Feedback: ${adminFeedback.slice(0, 200)}` : ''}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// =========================================================
// Certificates
// =========================================================
export async function issueCertificateIfEligible(params: {
  userId: string;
  studentName: string;
  course: Course;
}): Promise<Certificate> {
  const path = 'certificates';
  try {
    // Check if student already holds an active certificate for this course
    const existingQ = query(
      collection(db, 'certificates'),
      where('userId', '==', params.userId),
      where('courseId', '==', params.course.id),
      limit(1)
    );
    const existingSnap = await getDocs(existingQ);
    if (!existingSnap.empty) {
      const d = existingSnap.docs[0];
      return { id: d.id, ...(d.data() as Omit<Certificate, 'id'>) };
    }

    const certificateId = generateCertificateId();
    const completionDate = new Date().toISOString().slice(0, 10);
    const payload = {
      certificateId,
      userId: params.userId,
      studentName: (params.studentName.trim() || 'SOM Learner').slice(0, 160),
      courseId: params.course.id,
      courseTitle: (params.course.title.trim() || 'Course').slice(0, 200),
      instructorName: (params.course.instructorName || 'SOM LANGUAGE').slice(0, 120),
      completionDate,
      revoked: false,
      createdAt: serverTimestamp(),
    };

    await setDoc(doc(db, 'certificates', certificateId), payload);

    await logAnalyticsEvent('certificate_issued', `/verify/${certificateId}`, {
      userId: params.userId,
      courseId: params.course.id,
      detail: certificateId,
    });

    await createNotification({
      targetUserId: params.userId,
      type: 'certificate',
      title: `Certificate Awarded: ${params.course.title}`,
      message: `Your free verified certificate (${certificateId}) is ready to download as a PDF.`,
      link: `verify:${certificateId}`,
    });

    return {
      id: certificateId,
      ...payload,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function verifyCertificateById(certificateId: string): Promise<Certificate | null> {
  const cleaned = certificateId.trim();
  if (!cleaned || !/^[a-zA-Z0-9_-]{4,64}$/.test(cleaned)) return null;
  const path = `certificates/${cleaned}`;
  try {
    const snap = await getDoc(doc(db, 'certificates', cleaned));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<Certificate, 'id'>) };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function fetchStudentCertificates(userId: string): Promise<Certificate[]> {
  const path = 'certificates';
  try {
    const q = query(
      collection(db, 'certificates'),
      where('userId', '==', userId),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Certificate, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchAllCertificatesAdmin(): Promise<Certificate[]> {
  const path = 'certificates';
  try {
    const q = query(collection(db, 'certificates'), orderBy('createdAt', 'desc'), limit(250));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Certificate, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function toggleCertificateRevoked(certificateId: string, revoked: boolean): Promise<void> {
  const path = `certificates/${certificateId}`;
  try {
    await updateDoc(doc(db, 'certificates', certificateId), { revoked });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// =========================================================
// Community Discussions & Moderation
// =========================================================
export async function fetchCommunityPosts(includeHidden = false): Promise<CommunityPost[]> {
  const path = 'community_posts';
  try {
    const q = includeHidden
      ? query(collection(db, 'community_posts'), orderBy('createdAt', 'desc'), limit(100))
      : query(
          collection(db, 'community_posts'),
          where('hidden', '==', false),
          limit(100)
        );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityPost, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createCommunityPost(params: {
  authorId: string;
  authorName: string;
  authorPhoto?: string;
  courseId?: string;
  courseTitle?: string;
  title: string;
  content: string;
}): Promise<string> {
  const path = 'community_posts';
  try {
    const ref = await addDoc(collection(db, 'community_posts'), {
      authorId: params.authorId,
      authorName: params.authorName.slice(0, 120),
      authorPhoto: (params.authorPhoto || '').slice(0, 2000),
      courseId: (params.courseId || '').slice(0, 128),
      courseTitle: (params.courseTitle || '').slice(0, 160),
      title: params.title.trim().slice(0, 200),
      content: params.content.trim().slice(0, 5000),
      hidden: false,
      pinned: false,
      replyCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function moderateCommunityPost(
  postId: string,
  updates: { hidden?: boolean; pinned?: boolean }
): Promise<void> {
  const path = `community_posts/${postId}`;
  try {
    await updateDoc(doc(db, 'community_posts', postId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCommunityPost(postId: string): Promise<void> {
  const path = `community_posts/${postId}`;
  try {
    await deleteDoc(doc(db, 'community_posts', postId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchPostReplies(postId: string, includeHidden = false): Promise<CommunityReply[]> {
  const path = `community_posts/${postId}/replies`;
  try {
    const q = includeHidden
      ? query(collection(db, 'community_posts', postId, 'replies'), orderBy('createdAt', 'asc'), limit(100))
      : query(
          collection(db, 'community_posts', postId, 'replies'),
          where('hidden', '==', false),
          limit(100)
        );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityReply, 'id'>) }))
      .sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createPostReply(params: {
  postId: string;
  authorId: string;
  authorName: string;
  authorPhoto?: string;
  content: string;
}): Promise<string> {
  const path = `community_posts/${params.postId}/replies`;
  try {
    const ref = await addDoc(collection(db, 'community_posts', params.postId, 'replies'), {
      postId: params.postId,
      authorId: params.authorId,
      authorName: params.authorName.slice(0, 120),
      authorPhoto: (params.authorPhoto || '').slice(0, 2000),
      content: params.content.trim().slice(0, 3000),
      hidden: false,
      createdAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'community_posts', params.postId), {
      replyCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// =========================================================
// Notifications & Announcements
// =========================================================
export async function fetchUserNotifications(userId: string): Promise<NotificationItem[]> {
  const path = 'notifications';
  try {
    const q = query(
      collection(db, 'notifications'),
      where('targetUserId', 'in', [userId, 'ALL']),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationItem, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchAllNotificationsAdmin(): Promise<NotificationItem[]> {
  const path = 'notifications';
  try {
    const q = query(
      collection(db, 'notifications'),
      where('targetUserId', '==', 'ALL'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationItem, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createNotification(data: {
  targetUserId: string;
  type: NotificationItem['type'];
  title: string;
  message: string;
  link?: string;
}): Promise<string> {
  const path = 'notifications';
  try {
    const ref = await addDoc(collection(db, 'notifications'), {
      targetUserId: data.targetUserId,
      type: data.type,
      title: data.title.trim().slice(0, 160),
      message: data.message.trim().slice(0, 1000),
      link: (data.link || '').slice(0, 300),
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  const path = `notifications/${notificationId}`;
  try {
    await updateDoc(doc(db, 'notifications', notificationId), {
      read: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// =========================================================
// Uploaded Video Library (Method B)
// =========================================================
export async function fetchUploadedVideosAdmin(): Promise<UploadedVideo[]> {
  const path = 'uploaded_videos';
  try {
    const q = query(collection(db, 'uploaded_videos'), orderBy('createdAt', 'desc'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UploadedVideo, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createUploadedVideoRecord(
  data: Omit<UploadedVideo, 'id' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const path = 'uploaded_videos';
  try {
    const ref = await addDoc(collection(db, 'uploaded_videos'), {
      title: data.title.trim().slice(0, 160),
      fileName: data.fileName.slice(0, 260),
      url: data.url.slice(0, 2000),
      mimeType: data.mimeType.slice(0, 100),
      sizeBytes: data.sizeBytes,
      durationSec: data.durationSec || 0,
      status: data.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateUploadedVideoTitle(videoId: string, title: string): Promise<void> {
  const path = `uploaded_videos/${videoId}`;
  try {
    await updateDoc(doc(db, 'uploaded_videos', videoId), {
      title: title.trim().slice(0, 160),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteUploadedVideoRecord(videoId: string): Promise<void> {
  const path = `uploaded_videos/${videoId}`;
  try {
    await deleteDoc(doc(db, 'uploaded_videos', videoId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// =========================================================
// Poster Assets (Course & Lesson Posters)
// =========================================================
export async function fetchPostersAdmin(): Promise<PosterAsset[]> {
  const path = 'posters';
  try {
    const q = query(collection(db, 'posters'), orderBy('createdAt', 'desc'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PosterAsset, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createPosterRecord(
  data: Omit<PosterAsset, 'id' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const path = 'posters';
  try {
    const ref = await addDoc(collection(db, 'posters'), {
      title: data.title.trim().slice(0, 160),
      description: (data.description || '').trim().slice(0, 1000),
      targetType: data.targetType,
      courseId: (data.courseId || '').slice(0, 128),
      lessonId: (data.lessonId || '').slice(0, 128),
      fileName: data.fileName.slice(0, 260),
      url: data.url.slice(0, 2000),
      mimeType: data.mimeType.slice(0, 100),
      sizeBytes: Math.max(0, data.sizeBytes),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updatePosterRecord(
  posterId: string,
  data: Partial<Omit<PosterAsset, 'id' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  const path = `posters/${posterId}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (data.title !== undefined) payload.title = data.title.trim().slice(0, 160);
    if (data.description !== undefined) payload.description = data.description.trim().slice(0, 1000);
    if (data.targetType !== undefined) payload.targetType = data.targetType;
    if (data.courseId !== undefined) payload.courseId = data.courseId.slice(0, 128);
    if (data.lessonId !== undefined) payload.lessonId = data.lessonId.slice(0, 128);
    if (data.fileName !== undefined) payload.fileName = data.fileName.slice(0, 260);
    if (data.url !== undefined) payload.url = data.url.slice(0, 2000);
    if (data.mimeType !== undefined) payload.mimeType = data.mimeType.slice(0, 100);
    if (data.sizeBytes !== undefined) payload.sizeBytes = Math.max(0, data.sizeBytes);

    await updateDoc(doc(db, 'posters', posterId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deletePosterRecord(posterId: string): Promise<void> {
  const path = `posters/${posterId}`;
  try {
    await deleteDoc(doc(db, 'posters', posterId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchAllLessonsForAdmin(courses: Course[]): Promise<Lesson[]> {
  if (courses.length === 0) return [];
  const lists = await Promise.all(
    courses.map((c) => fetchLessons(c.id).catch(() => [] as Lesson[]))
  );
  return lists.flat();
}

// =========================================================
// AI Tutor Logs & Website Analytics
// =========================================================
export async function saveAiTutorLog(data: Omit<AiTutorLog, 'id' | 'createdAt'>): Promise<void> {
  const path = 'ai_tutor_logs';
  try {
    await addDoc(collection(db, 'ai_tutor_logs'), {
      userId: data.userId,
      userName: (data.userName.trim() || 'SOM Learner').slice(0, 120),
      courseId: (data.courseId || '').slice(0, 128),
      courseTitle: (data.courseTitle || '').slice(0, 160),
      lessonTitle: (data.lessonTitle || '').slice(0, 160),
      language: (data.language.trim() || 'en').slice(0, 30),
      mode: (data.mode.trim() || 'ask').slice(0, 40),
      question: (data.question.trim() || 'Question').slice(0, 2000),
      answer: (data.answer.trim() || 'Answer').slice(0, 10000),
      createdAt: serverTimestamp(),
    });
    await logAnalyticsEvent('ai_tutor_query', `/tutor`, {
      userId: data.userId,
      courseId: data.courseId,
      detail: `${data.mode} (${data.language})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchAiTutorLogs(userId?: string): Promise<AiTutorLog[]> {
  const path = 'ai_tutor_logs';
  try {
    const q = userId
      ? query(
          collection(db, 'ai_tutor_logs'),
          where('userId', '==', userId),
          limit(50)
        )
      : query(collection(db, 'ai_tutor_logs'), orderBy('createdAt', 'desc'), limit(150));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<AiTutorLog, 'id'>) }))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function logAnalyticsEvent(
  eventType: AnalyticsEvent['eventType'],
  pathStr: string,
  extra?: { userId?: string; courseId?: string; lessonId?: string; detail?: string }
): Promise<void> {
  try {
    const payload: Record<string, unknown> = {
      eventType,
      path: pathStr.slice(0, 300) || '/',
      dateKey: getTodayDateKey(),
      createdAt: serverTimestamp(),
    };
    if (extra?.userId) payload.userId = extra.userId.slice(0, 128);
    if (extra?.courseId) payload.courseId = extra.courseId.slice(0, 128);
    if (extra?.lessonId) payload.lessonId = extra.lessonId.slice(0, 128);
    if (extra?.detail) payload.detail = extra.detail.slice(0, 500);

    await addDoc(collection(db, 'analytics_events'), payload);
  } catch {
    // Non-blocking telemetry
  }
}

export async function fetchAnalyticsEventsAdmin(): Promise<AnalyticsEvent[]> {
  const path = 'analytics_events';
  try {
    const q = query(collection(db, 'analytics_events'), orderBy('createdAt', 'desc'), limit(500));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AnalyticsEvent, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}
