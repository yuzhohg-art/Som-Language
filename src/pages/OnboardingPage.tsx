import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  Check,
  Globe2,
  Loader2,
  RefreshCw,
  Send,
  SkipForward,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { updateOwnUserProfile } from '../lib/db';
import { formatFriendlyError } from '../lib/errors';
import {
  ALL_LANGUAGES,
  STANDARD_SUBJECTS,
  StudentLearningProfile,
  SupportedLangCode,
} from '../types';

type OnboardingStage = 'welcome' | 'chat' | 'celebration';
type QuestionKey =
  | 'preferredName'
  | 'joinReason'
  | 'learningFocus'
  | 'interests'
  | 'preferredLanguage'
  | 'learningLevel'
  | 'goals';

interface ChatTurn {
  id: string;
  role: 'user' | 'model';
  text: string;
}

interface OnboardingApiResponse {
  reply: string;
  detectedLanguageCode: SupportedLangCode;
  nextQuestionKey: QuestionKey | 'complete';
  suggestedChips: string[];
  multiSelect: boolean;
  isComplete: boolean;
  extracted: Partial<StudentLearningProfile> & {
    preferredLanguage?: SupportedLangCode;
  };
}

const QUESTION_ORDER: QuestionKey[] = [
  'preferredName',
  'joinReason',
  'learningFocus',
  'interests',
  'preferredLanguage',
  'learningLevel',
  'goals',
];

const WELCOME_COPY: Record<
  string,
  {
    badge: string;
    greeting: string;
    subtext: string;
    langPrompt: string;
    startBtn: string;
    skipAllBtn: string;
    celebrationTitle: string;
    celebrationSubtitle: string;
    dashboardBtn: string;
    skipQuestionBtn: string;
    finishNowBtn: string;
    inputPlaceholder: string;
    continueSelected: string;
    stepOf: string;
    firstQuestion: string;
  }
> = {
  en: {
    badge: 'Personal AI Learning Companion',
    greeting: 'Welcome to SOM LANGUAGE!',
    subtext:
      "I'm your personal learning assistant. I'd love to know a little about you so I can personalize your courses, language, and study path.",
    langPrompt: 'Choose your preferred language to chat in:',
    startBtn: "Let's Get Started",
    skipAllBtn: 'Skip for now & go to Dashboard',
    celebrationTitle: "You're all set! 🎉",
    celebrationSubtitle: 'Welcome to SOM LANGUAGE. Your learning journey starts now!',
    dashboardBtn: 'Open My Dashboard',
    skipQuestionBtn: 'Skip question',
    finishNowBtn: 'Finish & Dashboard',
    inputPlaceholder: 'Type your answer naturally...',
    continueSelected: 'Continue with selected',
    stepOf: 'Step {n} of {total}',
    firstQuestion: "Welcome to SOM LANGUAGE! 🌍 I'm your personal learning assistant. First up — what should I call you?",
  },
  so: {
    badge: 'Kaaliyaha Waxbarashada ee AI',
    greeting: 'Ku soo dhawoow SOM LANGUAGE!',
    subtext:
      'Waxaan ahay kaaliyahaaga waxbarashada. Waxaan jeclaan lahaa inaan wax yar kaa ogaado si aan u habeeyo koorsooyinkaaga, luqaddaada, iyo qorshahaaga waxbarasho.',
    langPrompt: 'Dooro luqadda aad jeceshahay inaan ku wada hadalno:',
    startBtn: 'Aan Bilowno',
    skipAllBtn: 'Hadda ka bood oo gal Dashboard-ka',
    celebrationTitle: 'Diyaar ayaad tahay! 🎉',
    celebrationSubtitle: 'Ku soo dhawoow SOM LANGUAGE. Safarkaaga waxbarasho hadda ayuu bilaabanayaa!',
    dashboardBtn: 'Fur Dashboard-kayga',
    skipQuestionBtn: 'Ka bood su’aasha',
    finishNowBtn: 'Dhamee & Dashboard',
    inputPlaceholder: 'Jawaabtaada si dabiici ah halkan ugu qor...',
    continueSelected: 'Ku sii wad xulashada',
    stepOf: 'Tallaabada {n} / {total}',
    firstQuestion: 'Ku soo dhawoow SOM LANGUAGE! 🌍 Waxaan ahay kaaliyahaaga waxbarashada. Ugu horreyn — magac maxaan kuugu yeeraa?',
  },
  ar: {
    badge: 'مساعد التعلم الشخصي بالذكاء الاصطناعي',
    greeting: 'مرحباً بك في SOM LANGUAGE!',
    subtext:
      'أنا مساعدك التعليمي الشخصي. يسعدني التعرف عليك قليلاً لتخصيص الدورات واللغة ومسار التعلم المناسب لك.',
    langPrompt: 'اختر لغتك المفضلة للمحادثة:',
    startBtn: 'لنبدأ الآن',
    skipAllBtn: 'تخطي والانتقال إلى لوحة التعلم',
    celebrationTitle: 'أنت جاهز تماماً! 🎉',
    celebrationSubtitle: 'مرحباً بك في SOM LANGUAGE. رحلتك التعليمية تبدأ الآن!',
    dashboardBtn: 'فتح لوحة التعلم',
    skipQuestionBtn: 'تخطي السؤال',
    finishNowBtn: 'إنهاء والانتقال للوحة',
    inputPlaceholder: 'اكتب إجابتك بشكل طبيعي...',
    continueSelected: 'متابعة بالخيارات المحددة',
    stepOf: 'الخطوة {n} من {total}',
    firstQuestion: 'مرحباً بك في SOM LANGUAGE! 🌍 أنا مساعدك التعليمي الشخصي. أولاً — ما الاسم الذي تحب أن أناديك به؟',
  },
};

function getCopy(lang: string) {
  return WELCOME_COPY[lang] || WELCOME_COPY.en;
}

const QUESTION_LABELS_BY_LANG: Record<string, Record<QuestionKey, string>> = {
  en: {
    preferredName: 'Your Name',
    joinReason: 'Why You Joined',
    learningFocus: 'What to Learn',
    interests: 'Favorite Subjects',
    preferredLanguage: 'Preferred Language',
    learningLevel: 'Current Level',
    goals: 'Future Goals',
  },
  so: {
    preferredName: 'Magacaaga',
    joinReason: 'Sababta Aad Ku Soo Biirtay',
    learningFocus: 'Waxa Aad Baranayso',
    interests: 'Maadooyinka Aad Xiisayso',
    preferredLanguage: 'Luqadda Waxbarashada',
    learningLevel: 'Heerkaaga Hadda',
    goals: 'Yoolalkaaga Mustaqbalka',
  },
  ar: {
    preferredName: 'الاسم المفضل',
    joinReason: 'سبب الانضمام',
    learningFocus: 'ماذا تريد أن تتعلم',
    interests: 'المواد المفضلة',
    preferredLanguage: 'اللغة المفضلة',
    learningLevel: 'المستوى الحالي',
    goals: 'الأهداف المستقبلية',
  },
};

function getQuestionLabel(lang: string, key: QuestionKey): string {
  return (QUESTION_LABELS_BY_LANG[lang] || QUESTION_LABELS_BY_LANG.en)[key] || QUESTION_LABELS_BY_LANG.en[key];
}

export function OnboardingPage() {
  const {
    profile,
    categories,
    language,
    setLanguage,
    setProfileState,
    getIdToken,
    setView,
    siteSettings,
  } = useApp();

  const shouldReduceMotion = useReducedMotion();
  const [stage, setStage] = useState<OnboardingStage>('welcome');
  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const [currentQuestionKey, setCurrentQuestionKey] = useState<QuestionKey>('preferredName');
  const [suggestedChips, setSuggestedChips] = useState<string[]>([]);
  const [multiSelect, setMultiSelect] = useState(false);
  const [selectedChips, setSelectedChips] = useState<string[]>([]);
  const [inputText, setInputText] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const [isStreamingReply, setIsStreamingReply] = useState(false);
  const [savingCompletion, setSavingCompletion] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [lastFailedAction, setLastFailedAction] = useState<{
    message: string;
    skipped: boolean;
  } | null>(null);

  const [collectedProfile, setCollectedProfile] = useState<StudentLearningProfile>({
    preferredName: profile?.displayName || '',
    interests: [],
  });
  const [preferredLangState, setPreferredLangState] = useState<string>(language || 'en');
  const [skippedKeys, setSkippedKeys] = useState<QuestionKey[]>([]);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const copy = getCopy(preferredLangState);

  const availableSubjects = useMemo(() => {
    const set = new Set<string>(STANDARD_SUBJECTS);
    categories.forEach((c) => {
      if (c.name) set.add(c.name);
    });
    return Array.from(set);
  }, [categories]);

  useEffect(() => {
    setPreferredLangState(language);
  }, [language]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: shouldReduceMotion ? 'auto' : 'smooth' });
  }, [messages, isThinking, stage, shouldReduceMotion]);

  const answeredOrSkippedCount = useMemo(() => {
    let count = 0;
    for (const key of QUESTION_ORDER) {
      if (skippedKeys.includes(key)) {
        count += 1;
        continue;
      }
      if (key === 'preferredLanguage' && messages.length > 0 && currentQuestionKey !== 'preferredLanguage') {
        if (preferredLangState && (collectedProfile.learningFocus || skippedKeys.length > 0)) {
          // Only count language as answered if explicitly collected in extracted or skipped
        }
      }
      if (key === 'interests' && collectedProfile.interests.length > 0) {
        count += 1;
      } else if (key !== 'interests' && key !== 'preferredLanguage') {
        const val = collectedProfile[key as keyof StudentLearningProfile];
        if (typeof val === 'string' && val.trim().length > 0) {
          count += 1;
        }
      }
    }
    const idx = QUESTION_ORDER.indexOf(currentQuestionKey);
    return Math.max(count, idx >= 0 ? idx : 0);
  }, [collectedProfile, currentQuestionKey, messages.length, preferredLangState, skippedKeys]);

  const progressPercent = useMemo(() => {
    if (stage === 'celebration') return 100;
    return Math.min(96, Math.max(12, Math.round(((answeredOrSkippedCount + 1) / QUESTION_ORDER.length) * 100)));
  }, [answeredOrSkippedCount, stage]);

  const finalizeOnboarding = useCallback(
    async (
      finalLearningProfile: StudentLearningProfile,
      finalLangCode: string,
      goDirectlyToDashboard = false
    ) => {
      if (!profile) {
        setView('student_dashboard');
        return;
      }
      setSavingCompletion(true);
      try {
        const cleanDisplayName = (
          finalLearningProfile.preferredName?.trim() ||
          profile.displayName ||
          'SOM Learner'
        ).slice(0, 120);

        const completedProfile: StudentLearningProfile = {
          preferredName: cleanDisplayName,
          joinReason: finalLearningProfile.joinReason || '',
          learningFocus: finalLearningProfile.learningFocus || '',
          interests: Array.isArray(finalLearningProfile.interests)
            ? finalLearningProfile.interests
            : [],
          learningLevel: finalLearningProfile.learningLevel || '',
          goals: finalLearningProfile.goals || '',
          aiSummary: finalLearningProfile.aiSummary || '',
          completedAt: new Date().toISOString(),
        };

        await updateOwnUserProfile(profile.uid, {
          displayName: cleanDisplayName,
          preferredLanguage: finalLangCode || language || 'en',
          onboardingCompleted: true,
          learningProfile: completedProfile,
        });

        setProfileState((prev) =>
          prev
            ? {
                ...prev,
                displayName: cleanDisplayName,
                preferredLanguage: finalLangCode || prev.preferredLanguage,
                onboardingCompleted: true,
                learningProfile: completedProfile,
              }
            : prev
        );

        if (finalLangCode && finalLangCode !== language) {
          setLanguage(finalLangCode);
        }

        if (goDirectlyToDashboard) {
          setView('student_dashboard');
        } else {
          setStage('celebration');
        }
      } catch (err) {
        console.error('Failed to save onboarding completion:', err);
        setApiError('Could not save your preferences right now. Please try again.');
      } finally {
        setSavingCompletion(false);
      }
    },
    [language, profile, setLanguage, setProfileState, setView]
  );

  const callOnboardingAi = useCallback(
    async (opts: {
      userMessage: string;
      skipped: boolean;
      nextCollected: StudentLearningProfile;
      nextSkippedKeys: QuestionKey[];
      nextHistory: ChatTurn[];
      activeLang: string;
      questionKey: QuestionKey;
    }) => {
      setIsThinking(true);
      setIsStreamingReply(false);
      setApiError(null);
      setLastFailedAction(null);

      const streamMsgId = `ai-${Date.now()}`;
      let createdMsg = false;
      let streamedText = '';

      try {
        const token = await getIdToken();
        if (!token) {
          throw new Error('Authentication session not ready. Please sign in again.');
        }

        const resp = await fetch('/api/ai/onboarding', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            stream: true,
            userMessage: opts.userMessage,
            skipped: opts.skipped,
            currentQuestionKey: opts.questionKey,
            collectedProfile: {
              ...opts.nextCollected,
              preferredLanguage: opts.activeLang,
            },
            skippedKeys: opts.nextSkippedKeys,
            language: opts.activeLang,
            history: opts.nextHistory.map((m) => ({ role: m.role, text: m.text })),
            googleName: profile?.displayName || '',
            availableSubjects,
          }),
        });

        const contentType = resp.headers.get('content-type') || '';
        if (!resp.ok || !contentType.includes('text/event-stream') || !resp.body) {
          const data = (await resp.json().catch(() => ({}))) as Partial<OnboardingApiResponse> & {
            error?: string;
          };
          throw new Error(data.error || 'Could not reach your AI learning assistant.');
        }

        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let finalMeta: Partial<OnboardingApiResponse> | null = null;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith('data:')) continue;
            const jsonStr = line.slice(5).trim();
            if (!jsonStr) continue;

            let eventData: Partial<OnboardingApiResponse> & {
              delta?: string;
              done?: boolean;
              error?: string;
            };
            try {
              eventData = JSON.parse(jsonStr);
            } catch {
              continue;
            }

            if (eventData.error) {
              throw new Error(eventData.error);
            }

            if (eventData.delta) {
              streamedText += eventData.delta;
              if (!createdMsg) {
                createdMsg = true;
                setIsStreamingReply(true);
                setMessages((prev) => [
                  ...prev,
                  { id: streamMsgId, role: 'model', text: streamedText },
                ]);
              } else {
                const currentSnapshot = streamedText;
                setMessages((prev) =>
                  prev.map((m) => (m.id === streamMsgId ? { ...m, text: currentSnapshot } : m))
                );
              }
            }

            if (eventData.done) {
              finalMeta = eventData;
            }
          }
        }

        if (!finalMeta) {
          throw new Error('Could not complete AI response. Please try again.');
        }

        const extracted = finalMeta.extracted || {};
        const mergedProfile: StudentLearningProfile = {
          preferredName: extracted.preferredName || opts.nextCollected.preferredName || '',
          joinReason: extracted.joinReason || opts.nextCollected.joinReason || '',
          learningFocus: extracted.learningFocus || opts.nextCollected.learningFocus || '',
          interests:
            Array.isArray(extracted.interests) && extracted.interests.length > 0
              ? Array.from(new Set([...(opts.nextCollected.interests || []), ...extracted.interests]))
              : opts.nextCollected.interests || [],
          learningLevel: extracted.learningLevel || opts.nextCollected.learningLevel || '',
          goals: extracted.goals || opts.nextCollected.goals || '',
          aiSummary: extracted.aiSummary || opts.nextCollected.aiSummary || '',
        };

        setCollectedProfile(mergedProfile);

        const nextLang =
          extracted.preferredLanguage || finalMeta.detectedLanguageCode || opts.activeLang;
        if (nextLang && nextLang !== preferredLangState) {
          setPreferredLangState(nextLang);
          setLanguage(nextLang);
        }

        setSuggestedChips(
          Array.isArray(finalMeta.suggestedChips) ? finalMeta.suggestedChips : []
        );
        setMultiSelect(Boolean(finalMeta.multiSelect));
        setSelectedChips([]);

        if (finalMeta.isComplete || finalMeta.nextQuestionKey === 'complete') {
          setTimeout(() => {
            finalizeOnboarding(mergedProfile, nextLang, false);
          }, 450);
        } else if (finalMeta.nextQuestionKey) {
          setCurrentQuestionKey(finalMeta.nextQuestionKey as QuestionKey);
        }
      } catch (err) {
        if (createdMsg && !streamedText.trim()) {
          setMessages((prev) => prev.filter((m) => m.id !== streamMsgId));
        }
        const friendly = formatFriendlyError(err, 'Something went wrong. Please try again.');
        const localizedFriendly =
          preferredLangState === 'so' && friendly.includes('high demand')
            ? 'Adeegga AI-ga wuxuu hadda hayaa mashquul badan. Fadlan dib u isku day ilbiriqsi kadib.'
            : preferredLangState === 'ar' && friendly.includes('high demand')
              ? 'خدمة الذكاء الاصطناعي مشغولة لحظياً بسبب الطلب المرتفع. يرجى المحاولة بعد لحظة.'
              : friendly;
        setApiError(localizedFriendly);
        setLastFailedAction({ message: opts.userMessage, skipped: opts.skipped });
      } finally {
        setIsThinking(false);
        setIsStreamingReply(false);
        setTimeout(() => inputRef.current?.focus(), 60);
      }
    },
    [
      availableSubjects,
      finalizeOnboarding,
      getIdToken,
      preferredLangState,
      profile?.displayName,
      setLanguage,
    ]
  );

  const handleStartConversation = () => {
    const initialCollected: StudentLearningProfile = {
      preferredName: '',
      interests: [],
    };
    const fullName = profile?.displayName?.trim() || '';
    const firstName = fullName.split(/\s+/)[0] || '';
    const nameChips = Array.from(
      new Set([firstName, fullName].filter((s) => s && s.toLowerCase() !== 'som learner'))
    );

    setCollectedProfile(initialCollected);
    setSkippedKeys([]);
    setCurrentQuestionKey('preferredName');
    setMultiSelect(false);
    setSelectedChips([]);
    setApiError(null);
    setSuggestedChips(nameChips);
    setMessages([
      {
        id: `ai-welcome-${Date.now()}`,
        role: 'model',
        text: getCopy(preferredLangState).firstQuestion,
      },
    ]);
    setStage('chat');
    setTimeout(() => inputRef.current?.focus(), 120);
  };

  const handleSendAnswer = async (textOverride?: string) => {
    const text = (textOverride ?? inputText).trim();
    if (!text || isThinking || savingCompletion) return;

    const userTurn: ChatTurn = {
      id: `user-${Date.now()}`,
      role: 'user',
      text,
    };
    const nextHistory = [...messages, userTurn];
    setMessages(nextHistory);
    setInputText('');
    setSelectedChips([]);

    await callOnboardingAi({
      userMessage: text,
      skipped: false,
      nextCollected: collectedProfile,
      nextSkippedKeys: skippedKeys,
      nextHistory,
      activeLang: preferredLangState,
      questionKey: currentQuestionKey,
    });
  };

  const handleSkipQuestion = async () => {
    if (isThinking || savingCompletion) return;
    const nextSkipped = Array.from(new Set([...skippedKeys, currentQuestionKey]));
    setSkippedKeys(nextSkipped);

    const userTurn: ChatTurn = {
      id: `skip-${Date.now()}`,
      role: 'user',
      text: copy.skipQuestionBtn,
    };
    const nextHistory = [...messages, userTurn];
    setMessages(nextHistory);
    setInputText('');
    setSelectedChips([]);

    await callOnboardingAi({
      userMessage: '',
      skipped: true,
      nextCollected: collectedProfile,
      nextSkippedKeys: nextSkipped,
      nextHistory,
      activeLang: preferredLangState,
      questionKey: currentQuestionKey,
    });
  };

  const handleChipClick = (chip: string) => {
    if (isThinking || savingCompletion) return;
    if (multiSelect) {
      setSelectedChips((prev) =>
        prev.includes(chip) ? prev.filter((item) => item !== chip) : [...prev, chip]
      );
    } else {
      handleSendAnswer(chip);
    }
  };

  const handleSubmitMultiSelect = () => {
    if (selectedChips.length === 0) return;
    handleSendAnswer(selectedChips.join(', '));
  };

  const handleRetryLast = async () => {
    if (!lastFailedAction) return;
    await callOnboardingAi({
      userMessage: lastFailedAction.message,
      skipped: lastFailedAction.skipped,
      nextCollected: collectedProfile,
      nextSkippedKeys: skippedKeys,
      nextHistory: messages,
      activeLang: preferredLangState,
      questionKey: currentQuestionKey,
    });
  };

  const handleLanguagePick = (code: string) => {
    setPreferredLangState(code);
    setLanguage(code);
  };

  const accentColor = siteSettings.accentColor || '#0284c7';
  const currentStepNumber = Math.min(
    QUESTION_ORDER.length,
    Math.max(1, QUESTION_ORDER.indexOf(currentQuestionKey) + 1)
  );

  return (
    <div className="relative min-h-[calc(100vh-4rem)] overflow-hidden bg-gradient-to-b from-slate-50 via-sky-50/40 to-white dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 px-4 py-6 sm:py-10 flex items-center justify-center">
      {/* Lightweight Floating Background Visuals */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <motion.div
          animate={
            shouldReduceMotion
              ? undefined
              : {
                  y: [0, -18, 0],
                  x: [0, 12, 0],
                  scale: [1, 1.05, 1],
                }
          }
          transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute -top-24 -left-20 w-72 h-72 sm:w-96 sm:h-96 rounded-full bg-sky-400/15 dark:bg-sky-500/10 blur-3xl"
        />
        <motion.div
          animate={
            shouldReduceMotion
              ? undefined
              : {
                  y: [0, 20, 0],
                  x: [0, -14, 0],
                  scale: [1, 1.07, 1],
                }
          }
          transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute -bottom-24 -right-20 w-80 h-80 sm:w-[28rem] sm:h-[28rem] rounded-full bg-indigo-400/15 dark:bg-indigo-500/10 blur-3xl"
        />
      </div>

      <div className="relative z-10 w-full max-w-2xl">
        <AnimatePresence mode="wait">
          {/* =========================================================
              STAGE 1: ANIMATED WELCOME EXPERIENCE
             ========================================================= */}
          {stage === 'welcome' && (
            <motion.div
              key="welcome"
              initial={shouldReduceMotion ? false : { opacity: 0, y: 20, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={shouldReduceMotion ? undefined : { opacity: 0, y: -16, scale: 0.98 }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl border border-slate-200/80 dark:border-slate-800 rounded-3xl shadow-2xl shadow-sky-900/5 p-6 sm:p-10 text-center space-y-7"
            >
              {/* Animated AI Companion Avatar */}
              <div className="flex justify-center">
                <div className="relative">
                  {!shouldReduceMotion && (
                    <motion.div
                      animate={{ scale: [1, 1.18, 1], opacity: [0.35, 0.12, 0.35] }}
                      transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
                      className="absolute inset-0 rounded-full bg-gradient-to-tr from-sky-500 to-indigo-500 blur-md"
                    />
                  )}
                  <div
                    style={{
                      background: `linear-gradient(135deg, ${accentColor}, #6366f1)`,
                    }}
                    className="relative w-20 h-20 rounded-full flex items-center justify-center text-white shadow-lg shadow-sky-500/25 ring-4 ring-white dark:ring-slate-900"
                  >
                    <Sparkles className="w-9 h-9" />
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <p className="text-xs font-semibold uppercase tracking-widest text-sky-600 dark:text-sky-400">
                  {copy.badge}
                </p>
                <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                  {copy.greeting} 🌍
                </h1>
                <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-lg mx-auto leading-relaxed">
                  {copy.subtext}
                </p>
              </div>

              {/* Language Selector Chips */}
              <div className="space-y-2.5 pt-1">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1.5">
                  <Globe2 className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  <span>{copy.langPrompt}</span>
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {ALL_LANGUAGES.map((lang) => {
                    const active = preferredLangState === lang.code;
                    return (
                      <motion.button
                        key={lang.code}
                        whileHover={shouldReduceMotion ? undefined : { scale: 1.04 }}
                        whileTap={shouldReduceMotion ? undefined : { scale: 0.96 }}
                        onClick={() => handleLanguagePick(lang.code)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border ${
                          active
                            ? 'bg-sky-600 text-white border-sky-600 shadow-sm shadow-sky-500/25'
                            : 'bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-sky-400'
                        }`}
                      >
                        {lang.nativeName}
                      </motion.button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col items-center gap-3 pt-2">
                <motion.button
                  whileHover={shouldReduceMotion ? undefined : { scale: 1.02 }}
                  whileTap={shouldReduceMotion ? undefined : { scale: 0.97 }}
                  onClick={handleStartConversation}
                  style={{
                    background: `linear-gradient(135deg, ${accentColor}, #4f46e5)`,
                  }}
                  className="w-full sm:w-auto min-w-[240px] px-7 py-3.5 rounded-2xl text-white font-semibold text-sm sm:text-base shadow-lg shadow-sky-600/20 flex items-center justify-center gap-2.5"
                >
                  <span>{copy.startBtn}</span>
                  <ArrowRight className="w-4 h-4" />
                </motion.button>

                <button
                  type="button"
                  disabled={savingCompletion}
                  onClick={() => finalizeOnboarding(collectedProfile, preferredLangState, true)}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 py-1.5 transition-colors disabled:opacity-50"
                >
                  {savingCompletion ? 'Opening dashboard...' : copy.skipAllBtn}
                </button>
              </div>
            </motion.div>
          )}

          {/* =========================================================
              STAGE 2: INTERACTIVE CONVERSATIONAL ONBOARDING
             ========================================================= */}
          {stage === 'chat' && (
            <motion.div
              key="chat"
              initial={shouldReduceMotion ? false : { opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={shouldReduceMotion ? undefined : { opacity: 0, y: -16 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-slate-200/80 dark:border-slate-800 rounded-3xl shadow-2xl shadow-sky-900/5 overflow-hidden flex flex-col h-[78vh] min-h-[520px] max-h-[760px]"
            >
              {/* Header & Animated Progress */}
              <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 space-y-3 bg-white/70 dark:bg-slate-900/70">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      style={{
                        background: `linear-gradient(135deg, ${accentColor}, #6366f1)`,
                      }}
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0 shadow-sm"
                    >
                      <Sparkles className={`w-5 h-5 ${isThinking ? 'animate-pulse' : ''}`} />
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white truncate">
                        {siteSettings.siteName} AI Guide
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {copy.stepOf
                          .replace('{n}', String(currentStepNumber))
                          .replace('{total}', String(QUESTION_ORDER.length))}{' '}
                        · {getQuestionLabel(preferredLangState, currentQuestionKey)}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={savingCompletion}
                    onClick={() => finalizeOnboarding(collectedProfile, preferredLangState, true)}
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors shrink-0 disabled:opacity-50"
                  >
                    {savingCompletion ? 'Saving...' : copy.finishNowBtn}
                  </button>
                </div>

                {/* Animated Progress Bar */}
                <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <motion.div
                    initial={{ width: '10%' }}
                    animate={{ width: `${progressPercent}%` }}
                    transition={{ duration: 0.45, ease: 'easeOut' }}
                    style={{
                      background: `linear-gradient(90deg, ${accentColor}, #6366f1)`,
                    }}
                    className="h-full rounded-full"
                  />
                </div>
              </div>

              {/* Conversation Messages */}
              <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-4">
                {messages.map((msg) => (
                  <motion.div
                    key={msg.id}
                    initial={shouldReduceMotion ? false : { opacity: 0, y: 10, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ duration: 0.25 }}
                    className={`flex items-end gap-2.5 ${
                      msg.role === 'user' ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    {msg.role === 'model' && (
                      <div
                        style={{
                          background: `linear-gradient(135deg, ${accentColor}, #6366f1)`,
                        }}
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0 mb-0.5"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                      </div>
                    )}

                    <div
                      className={`max-w-[85%] sm:max-w-[78%] px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                        msg.role === 'user'
                          ? 'bg-sky-600 text-white rounded-2xl rounded-br-md shadow-sm'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-2xl rounded-bl-md'
                      }`}
                    >
                      {msg.text}
                    </div>
                  </motion.div>
                ))}

                {/* Animated Typing Indicator (shown only briefly before first streamed token) */}
                {isThinking && !isStreamingReply && (
                  <motion.div
                    initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="flex items-end gap-2.5"
                  >
                    <div
                      style={{
                        background: `linear-gradient(135deg, ${accentColor}, #6366f1)`,
                      }}
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                    </div>
                    <div className="px-4 py-3 rounded-2xl rounded-bl-md bg-slate-100 dark:bg-slate-800 flex items-center gap-1.5">
                      {[0, 1, 2].map((dot) => (
                        <motion.span
                          key={dot}
                          animate={
                            shouldReduceMotion
                              ? undefined
                              : { y: [0, -4, 0], opacity: [0.4, 1, 0.4] }
                          }
                          transition={{
                            duration: 0.8,
                            repeat: Infinity,
                            delay: dot * 0.15,
                          }}
                          className="w-2 h-2 rounded-full bg-sky-500 dark:bg-sky-400"
                        />
                      ))}
                    </div>
                  </motion.div>
                )}

                {apiError && (
                  <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-200 space-y-2.5">
                    <p>{apiError}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      {lastFailedAction && (
                        <button
                          type="button"
                          onClick={handleRetryLast}
                          className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold flex items-center gap-1.5"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Retry</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => finalizeOnboarding(collectedProfile, preferredLangState, true)}
                        className="px-3 py-1.5 rounded-lg border border-rose-300 dark:border-rose-800 font-medium"
                      >
                        {copy.finishNowBtn}
                      </button>
                    </div>
                  </div>
                )}

                <div ref={chatEndRef} />
              </div>

              {/* Interactive Suggested Answer Buttons */}
              {!isThinking && suggestedChips.length > 0 && (
                <div className="px-4 sm:px-6 pb-3 pt-1 flex flex-col gap-2 bg-slate-50/60 dark:bg-slate-950/40 border-t border-slate-100 dark:border-slate-800/70">
                  <div className="flex flex-wrap gap-2 pt-2">
                    {suggestedChips.map((chip) => {
                      const isSelected = selectedChips.includes(chip);
                      return (
                        <motion.button
                          key={chip}
                          type="button"
                          whileHover={shouldReduceMotion ? undefined : { scale: 1.03 }}
                          whileTap={shouldReduceMotion ? undefined : { scale: 0.96 }}
                          onClick={() => handleChipClick(chip)}
                          className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all flex items-center gap-1.5 ${
                            isSelected
                              ? 'bg-sky-600 text-white border-sky-600 shadow-sm'
                              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-sky-500 hover:text-sky-600 dark:hover:text-sky-400'
                          }`}
                        >
                          {isSelected && <Check className="w-3.5 h-3.5" />}
                          <span>{chip}</span>
                        </motion.button>
                      );
                    })}
                  </div>

                  {multiSelect && selectedChips.length > 0 && (
                    <div>
                      <button
                        type="button"
                        onClick={handleSubmitMultiSelect}
                        className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm"
                      >
                        <span>
                          {copy.continueSelected} ({selectedChips.length})
                        </span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Answer Input + Skip Question */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendAnswer();
                }}
                className="p-3 sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-2"
              >
                <input
                  ref={inputRef}
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  disabled={isThinking || savingCompletion}
                  placeholder={copy.inputPlaceholder}
                  className="flex-1 min-w-0 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-500"
                />

                <button
                  type="button"
                  onClick={handleSkipQuestion}
                  disabled={isThinking || savingCompletion}
                  title={copy.skipQuestionBtn}
                  className="px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-1 shrink-0 disabled:opacity-40"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{copy.skipQuestionBtn}</span>
                </button>

                <button
                  type="submit"
                  disabled={!inputText.trim() || isThinking || savingCompletion}
                  style={{ backgroundColor: accentColor }}
                  className="p-2.5 rounded-xl text-white hover:opacity-90 disabled:opacity-40 transition-opacity shrink-0"
                >
                  {isThinking ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                </button>
              </form>
            </motion.div>
          )}

          {/* =========================================================
              STAGE 3: FINAL CELEBRATION EXPERIENCE
             ========================================================= */}
          {stage === 'celebration' && (
            <motion.div
              key="celebration"
              initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.94, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              className="relative bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-slate-200/80 dark:border-slate-800 rounded-3xl shadow-2xl shadow-sky-900/10 p-6 sm:p-10 text-center space-y-6 overflow-hidden"
            >
              {/* Lightweight Animated Celebration Sparkles */}
              {!shouldReduceMotion && (
                <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-32 overflow-hidden">
                  {[
                    { left: '14%', delay: 0, color: 'bg-sky-400' },
                    { left: '28%', delay: 0.15, color: 'bg-amber-400' },
                    { left: '46%', delay: 0.08, color: 'bg-emerald-400' },
                    { left: '66%', delay: 0.22, color: 'bg-indigo-400' },
                    { left: '84%', delay: 0.12, color: 'bg-pink-400' },
                  ].map((p, idx) => (
                    <motion.span
                      key={idx}
                      initial={{ y: -12, opacity: 0, scale: 0.6 }}
                      animate={{ y: [0, 36, 72], opacity: [0, 1, 0], scale: [0.8, 1.1, 0.7] }}
                      transition={{ duration: 2.2, delay: p.delay, repeat: Infinity, repeatDelay: 1.2 }}
                      style={{ left: p.left }}
                      className={`absolute top-3 w-2.5 h-2.5 rounded-full ${p.color}`}
                    />
                  ))}
                </div>
              )}

              <motion.div
                initial={shouldReduceMotion ? false : { scale: 0.5, rotate: -10 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 260, damping: 18 }}
                className="w-20 h-20 mx-auto rounded-full bg-gradient-to-tr from-emerald-500 to-sky-500 flex items-center justify-center text-white shadow-lg shadow-emerald-500/25"
              >
                <Check className="w-10 h-10 stroke-[2.5]" />
              </motion.div>

              <div className="space-y-2">
                <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white">
                  {copy.celebrationTitle}
                </h1>
                <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-md mx-auto">
                  {copy.celebrationSubtitle}
                </p>
              </div>

              {/* Saved Profile Summary */}
              {(collectedProfile.preferredName ||
                collectedProfile.learningFocus ||
                collectedProfile.interests.length > 0 ||
                collectedProfile.learningLevel ||
                collectedProfile.goals ||
                collectedProfile.aiSummary) && (
                <div className="text-left bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-5 space-y-3">
                  {collectedProfile.aiSummary && (
                    <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                      {collectedProfile.aiSummary}
                    </p>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
                    {collectedProfile.preferredName && (
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">Name: </span>
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {collectedProfile.preferredName}
                        </span>
                      </div>
                    )}
                    {collectedProfile.learningLevel && (
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">Level: </span>
                        <span className="font-semibold text-slate-900 dark:text-white capitalize">
                          {collectedProfile.learningLevel}
                        </span>
                      </div>
                    )}
                    {collectedProfile.learningFocus && (
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">Focus: </span>
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {collectedProfile.learningFocus}
                        </span>
                      </div>
                    )}
                    <div>
                      <span className="text-slate-500 dark:text-slate-400">Language: </span>
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {ALL_LANGUAGES.find((l) => l.code === preferredLangState)?.nativeName ||
                          preferredLangState}
                      </span>
                    </div>
                  </div>

                  {collectedProfile.interests.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {collectedProfile.interests.map((interest) => (
                        <span
                          key={interest}
                          className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-medium text-sky-700 dark:text-sky-300"
                        >
                          {interest}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <motion.button
                whileHover={shouldReduceMotion ? undefined : { scale: 1.02 }}
                whileTap={shouldReduceMotion ? undefined : { scale: 0.97 }}
                onClick={() => setView('student_dashboard')}
                style={{
                  background: `linear-gradient(135deg, ${accentColor}, #4f46e5)`,
                }}
                className="w-full sm:w-auto min-w-[240px] px-7 py-3.5 rounded-2xl text-white font-semibold text-sm sm:text-base shadow-lg shadow-sky-600/20 inline-flex items-center justify-center gap-2"
              >
                <span>{copy.dashboardBtn}</span>
                <ArrowRight className="w-4 h-4" />
              </motion.button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
