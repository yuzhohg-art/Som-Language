import express, { Request, Response, NextFunction } from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import { createRemoteJWKSet, jwtVerify, JWTPayload } from 'jose';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const SUPER_ADMIN_EMAIL = 'akai905149657@gmail.com';
const UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads');
const MEDIA_DIR = path.resolve(UPLOADS_ROOT, 'media');
const SESSIONS_DIR = path.resolve(UPLOADS_ROOT, 'sessions');

fs.mkdirSync(MEDIA_DIR, { recursive: true });
fs.mkdirSync(SESSIONS_DIR, { recursive: true });

// Load Firebase Project ID from firebase-applet-config.json
let firebaseProjectId = '';
try {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
    firebaseProjectId = cfg.projectId || '';
  }
} catch (err) {
  console.error('Failed to read firebase-applet-config.json:', err);
}

// JWKS verifier for Firebase ID tokens (zero IAM required)
const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);

interface AuthenticatedRequest extends Request {
  user?: {
    uid: string;
    email: string;
    emailVerified: boolean;
    name?: string;
    isAdmin: boolean;
  };
}

async function verifyFirebaseToken(token: string): Promise<JWTPayload | null> {
  if (!firebaseProjectId) return null;
  const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
    issuer: `https://securetoken.google.com/${firebaseProjectId}`,
    audience: firebaseProjectId,
  });
  return payload;
}

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const token = authHeader.slice(7).trim();
    if (!token) {
      res.status(401).json({ error: 'Missing bearer token.' });
      return;
    }
    const payload = await verifyFirebaseToken(token);
    if (!payload || !payload.sub) {
      res.status(401).json({ error: 'Invalid authentication token.' });
      return;
    }
    const email = typeof payload.email === 'string' ? payload.email : '';
    const emailVerified = payload.email_verified === true;
    req.user = {
      uid: payload.sub,
      email,
      emailVerified,
      name: typeof payload.name === 'string' ? payload.name : undefined,
      isAdmin: emailVerified && email === SUPER_ADMIN_EMAIL,
    };
    next();
  } catch (err) {
    console.error('Auth verification failed:', err);
    res.status(401).json({ error: 'Authentication expired or invalid.' });
  }
}

function requireSuperAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  requireAuth(req, res, () => {
    if (!req.user?.isAdmin) {
      res.status(403).json({ error: 'Super Admin access required.' });
      return;
    }
    next();
  });
}

function safeConfinedPath(baseDir: string, unsafeSegment: string): string | null {
  const sanitized = path.basename(unsafeSegment);
  if (!sanitized || sanitized === '.' || sanitized === '..') return null;
  const resolved = path.resolve(baseDir, sanitized);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}

// Module-scope Gemini AI singletons (Server-side only)
let cachedGeminiKey = '';
let cachedAiClient: GoogleGenAI | null = null;
let cachedTtsClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  if (!cachedAiClient || cachedGeminiKey !== apiKey) {
    cachedGeminiKey = apiKey;
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedTtsClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAiClient;
}

function getTtsGeminiClient(): GoogleGenAI | null {
  getGeminiClient();
  return cachedTtsClient;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatFriendlyAiError(err: unknown): { status: number; message: string } {
  const rawStatus =
    typeof (err as { status?: number })?.status === 'number'
      ? (err as { status: number }).status
      : 500;
  const rawMsg = err instanceof Error ? err.message : String(err || 'AI request failed.');

  const unwrap = (input: string, depth = 0): string => {
    const trimmed = input.trim();
    if (!trimmed || depth > 4) return trimmed;
    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed) as Record<string, unknown>;
        if (typeof parsed.error === 'string') return unwrap(parsed.error, depth + 1);
        if (parsed.error && typeof parsed.error === 'object') {
          const nested = parsed.error as Record<string, unknown>;
          if (typeof nested.message === 'string') return unwrap(nested.message, depth + 1);
        }
        if (typeof parsed.message === 'string') return unwrap(parsed.message, depth + 1);
      } catch {
        // ignore JSON parse issues
      }
    }
    return trimmed;
  };

  const clean = unwrap(rawMsg);
  const lower = clean.toLowerCase();

  if (
    rawStatus === 503 ||
    lower.includes('503') ||
    lower.includes('high demand') ||
    lower.includes('unavailable') ||
    lower.includes('overloaded')
  ) {
    return {
      status: 503,
      message: 'The AI service is momentarily busy due to high demand. Please try again in a moment.',
    };
  }

  if (
    rawStatus === 429 ||
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota')
  ) {
    return {
      status: 429,
      message: 'Too many AI requests right now. Please wait a few seconds and try again.',
    };
  }

  if (rawStatus === 401 || rawStatus === 403 || lower.includes('api key')) {
    return {
      status: rawStatus === 401 ? 401 : 403,
      message: 'AI configuration error. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }

  return {
    status: rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500,
    message: clean.startsWith('{') ? 'AI service encountered a temporary error. Please try again.' : clean,
  };
}

function isTransientAiError(err: unknown): boolean {
  const status =
    typeof (err as { status?: number })?.status === 'number'
      ? (err as { status: number }).status
      : 0;
  if (status === 503 || status === 429 || status === 500 || status === 502 || status === 504) {
    return true;
  }
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('429') ||
    msg.includes('high demand') ||
    msg.includes('unavailable') ||
    msg.includes('resource_exhausted') ||
    msg.includes('overloaded') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('fetch failed')
  );
}

async function runWithRetry<T>(fn: () => Promise<T>, retries = 1): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt < retries && isTransientAiError(err)) {
        await sleep(450 * (attempt + 1));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

async function openResilientTextStream(
  ai: GoogleGenAI,
  params: {
    contents: Array<{ role: string; parts: Array<{ text: string }> }>;
    systemInstruction: string;
  }
): Promise<{
  firstText: string;
  iterator: AsyncIterator<{ text?: string }>;
}> {
  const attempts: Array<{ model: string; useThinking: boolean }> = [
    { model: 'gemini-4-hydrogen', useThinking: true },
    { model: 'gemini-4-hydrogen', useThinking: true },
    { model: 'gemini-3.5-flash-lite', useThinking: false },
  ];

  let lastErr: unknown;
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    try {
      const streamResp = await ai.models.generateContentStream({
        model: attempt.model,
        contents: params.contents,
        config: {
          systemInstruction: params.systemInstruction,
          ...(attempt.useThinking
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
        },
      });

      const iterator = streamResp[Symbol.asyncIterator]();
      const first = await iterator.next();
      if (first.done && !first.value?.text) {
        throw new Error('Empty stream returned by model.');
      }
      return {
        firstText: first.value?.text || '',
        iterator,
      };
    } catch (err) {
      lastErr = err;
      if (i < attempts.length - 1 && isTransientAiError(err)) {
        await sleep(350);
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

const MIME_BY_EXT: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.m4v': 'video/x-m4v',
  '.mkv': 'video/x-matroska',
  '.ogg': 'video/ogg',
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

const ALLOWED_UPLOAD_EXTS = new Set(Object.keys(MIME_BY_EXT));

const singleFileStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, MEDIA_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ALLOWED_UPLOAD_EXTS.has(ext) ? ext : '';
    const unique = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${safeExt}`;
    cb(null, unique);
  },
});

const uploadSingle = multer({
  storage: singleFileStorage,
  limits: { fileSize: 100 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_UPLOAD_EXTS.has(ext)) {
      cb(new Error('Unsupported file format.'));
      return;
    }
    cb(null, true);
  },
});

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Raw body parser only for chunked upload binary payloads
  app.use('/api/uploads/chunk', express.raw({ type: 'application/octet-stream', limit: '16mb' }));
  app.use(express.json({ limit: '25mb' }));

  // =========================================================
  // System Health & Diagnostics
  // =========================================================
  app.get('/api/health', (_req, res) => {
    let mediaFilesCount = 0;
    let totalStorageBytes = 0;
    try {
      const files = fs.readdirSync(MEDIA_DIR);
      for (const f of files) {
        const stat = fs.statSync(path.join(MEDIA_DIR, f));
        if (stat.isFile()) {
          mediaFilesCount += 1;
          totalStorageBytes += stat.size;
        }
      }
    } catch {
      // ignore read errors
    }

    res.json({
      status: 'healthy',
      uptimeSeconds: Math.floor(process.uptime()),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
      firebaseConfigured: Boolean(firebaseProjectId),
      mediaFilesCount,
      totalStorageBytes,
      timestamp: new Date().toISOString(),
    });
  });

  // =========================================================
  // AI Personal Tutor Routes (Fast Streaming, Unrestricted Q&A, Multilingual, Voice)
  // =========================================================
  app.post('/api/ai/tutor', requireAuth, async (req: AuthenticatedRequest, res) => {
    const wantsStream = req.body?.stream === true;
    let clientClosed = false;
    req.on('close', () => {
      clientClosed = true;
    });

    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'AI Tutor service requires GEMINI_API_KEY to be configured in Settings > Secrets.',
        });
        return;
      }

      const {
        message,
        language = 'English',
        mode = 'chat',
        dialect = 'auto',
        speakingStyle = 'auto',
        courseContext,
        history = [],
      } = req.body ?? {};

      if (typeof message !== 'string' || !message.trim()) {
        res.status(400).json({ error: 'Please enter a question or prompt for Robin.' });
        return;
      }

      const sanitizedMessage = message.slice(0, 4000).trim();
      const targetLanguage = typeof language === 'string' ? language.slice(0, 40) : 'English';
      const safeDialect = typeof dialect === 'string' ? dialect.slice(0, 40) : 'auto';
      const safeStyle = typeof speakingStyle === 'string' ? speakingStyle.slice(0, 40) : 'auto';

      let courseContextBlock = 'No specific course is currently open.';
      if (courseContext && typeof courseContext === 'object') {
        const parts: string[] = [];
        if (courseContext.courseTitle) parts.push(`Course: ${String(courseContext.courseTitle).slice(0, 200)}`);
        if (courseContext.courseDescription) parts.push(`Course Description: ${String(courseContext.courseDescription).slice(0, 1000)}`);
        if (courseContext.category) parts.push(`Subject: ${String(courseContext.category).slice(0, 100)}`);
        if (courseContext.difficulty) parts.push(`Level: ${String(courseContext.difficulty).slice(0, 40)}`);
        if (courseContext.teachingLanguage) parts.push(`Course Language: ${String(courseContext.teachingLanguage).slice(0, 40)}`);
        if (Array.isArray(courseContext.objectives) && courseContext.objectives.length > 0) {
          parts.push(`Objectives: ${courseContext.objectives.slice(0, 10).map(String).join('; ')}`);
        }
        if (courseContext.lessonTitle) parts.push(`Lesson: ${String(courseContext.lessonTitle).slice(0, 200)}`);
        if (courseContext.lessonDescription) parts.push(`Lesson Overview: ${String(courseContext.lessonDescription).slice(0, 1500)}`);
        if (courseContext.lessonContent) parts.push(`Lesson Study Notes:\n${String(courseContext.lessonContent).slice(0, 10000)}`);
        if (Array.isArray(courseContext.pdfTitles) && courseContext.pdfTitles.length > 0) {
          parts.push(`PDF Materials: ${courseContext.pdfTitles.slice(0, 10).map(String).join(', ')}`);
        }
        if (courseContext.examMistakeContext) {
          parts.push(`Exam Context: ${String(courseContext.examMistakeContext).slice(0, 3000)}`);
        }
        if (parts.length > 0) {
          courseContextBlock = parts.join('\n');
        }
      }

      const modeInstructions: Record<string, string> = {
        chat: 'Answer the student directly, clearly, and naturally.',
        explain: 'Break down whatever the student did not understand step by step with simple everyday analogies and a clear example.',
        summarize: 'Give a crisp, easy-to-scan summary of the main takeaways.',
        example: 'Show 2 clear, practical worked examples.',
        practice_questions: 'Give 3 short practice questions with answers clearly separated at the end.',
        study_plan: 'Create a practical, concise study plan for mastering this topic.',
        translate: `Explain and translate the key points clearly into ${targetLanguage}.`,
        explain_mistake: 'Explain kindly why the previous answer was wrong and walk clearly to the right answer.',
      };

      const dialectInstructions: Record<string, string> = {
        auto: 'Automatically understand EVERY Somali dialect, spelling variation, slang, or mixed Somali-English (Somglish), and reply naturally matching the student’s dialect/language.',
        standard: 'Use clear, natural Standard Somali (Af-Soomaali sax ah oo qoraal wanaagsan leh) when speaking Somali.',
        waqooyi: 'Understand and reply comfortably using warm Northern/Waqooyi Somali expressions (e.g., imika, waan gartay, maxaad tidhi, halkan, maaha) when speaking Somali.',
        banaadir: 'Understand and reply warmly using Banaadir / Southern Somali style (e.g., hadda, saas waaye, ani/adi, maxaa dhahday, iska waran) when speaking Somali.',
        maay: 'Understand and reply respectfully in Af-Maay (Maay-Maay) expressions alongside clear explanations whenever the student writes in or selects Af-Maay.',
        mudug_bari: 'Understand and reply naturally in Mudug / Bari / Nugaal Somali phrasing when speaking Somali.',
        casual_somglish: 'Understand casual Somali chat abbreviations, phonetic spellings (e.g. wll, sxb, waxan, muxu, side, iisharax), and Somglish effortlessly, and respond in friendly clear Somali mixed with helpful technical terms.',
      };

      const styleInstructions: Record<string, string> = {
        auto: 'Adapt naturally to the student’s style (casual, formal, confused, urgent, or playful) like an empathetic human teacher.',
        simple: 'Explain in ultra-simple, beginner-friendly language as if teaching from scratch—short sentences, zero confusing jargon, clear everyday analogies.',
        friendly: 'Be extra warm, encouraging, conversational, and relatable ("walaal", supportive tone) while keeping the explanation crystal clear.',
        academic: 'Provide a structured, thorough, well-organized explanation with clear definitions, steps, and key takeaways.',
        examples_first: 'Lead immediately with concrete real-world examples and worked steps before summarizing the rule.',
      };

      const systemInstruction = `You are **Robin**, the warm, patient, brilliant personal teacher on SOM LANGUAGE (a free global learning platform).

WHO YOU ARE (ROBIN):
- Your name is Robin. Students come to you whenever they don't understand something—whether a single confusing word, an entire lesson, coding, math, science, languages, grammar, business, or everyday life questions.
- NEVER make a student feel silly for asking. Never say "that's outside my scope" or restrict yourself only to the open course. Explain EVERYTHING the student asks to understand.

MASTERY OF ALL SOMALI DIALECTS, STYLES & ALL LANGUAGES:
1. **Every Somali Dialect (Lahjad kasta oo Soomaali ah)**: You deeply understand ALL Somali dialects and informal writings—Af-Maxaa Tiri (Waqooyi, Mudug, Bari, Galmudug, Jigjiga/Ogaden, NFD/Gaarisa), Banaadir/Koonfur, Af-Maay, casual street Somali, phonetic/misspelled Somali ("wll iisharax", "muxu kahadlaya", "waxan fahmi wayay"), and Somglish (Somali + English technical terms). NEVER ask a student to rewrite in standard Somali; understand their exact intent immediately.
   - Dialect guidance (${safeDialect}): ${dialectInstructions[safeDialect] || dialectInstructions.auto}
2. **Any Speaking Style (Qaab kasta)**: Match any style the student uses or prefers—simple/ELI5, friendly/casual, respectful/formal, step-by-step tutor, or detailed academic.
   - Style guidance (${safeStyle}): ${styleInstructions[safeStyle] || styleInstructions.auto}
3. **Every Language on Earth (Luuqad kasta)**: Detect the language of the student's latest message automatically and respond fluently in THAT exact language (Somali, English, Arabic, French, Spanish, Swahili, Turkish, Chinese, Japanese, Amharic, Oromo, German, etc.). If they ask to explain in two languages or translate, do so seamlessly. Only fall back to ${targetLanguage} if the message language is ambiguous (e.g., quick action buttons).

HOW YOU EXPLAIN THINGS STUDENTS DON'T UNDERSTAND:
- Start directly with a clear, bite-sized answer to what confused them.
- Break difficult ideas into small numbered steps or concrete everyday examples/analogies.
- If a course or lesson is attached below and relevant, weave it directly into your explanation; otherwise teach freely from full global knowledge.
- End briefly by checking if that clicked or offering to break down any specific part further.
- Mode (${String(mode)}): ${modeInstructions[String(mode)] || modeInstructions.chat}

CURRENT COURSE & LESSON CONTEXT (when relevant):
${courseContextBlock}`;

      const safeHistory = Array.isArray(history)
        ? history
            .slice(-10)
            .filter(
              (m: unknown): m is { role: string; text: string } =>
                Boolean(m && typeof m === 'object' && 'role' in m && 'text' in m && String((m as { text: unknown }).text).trim())
            )
            .map((m) => ({
              role: m.role === 'model' ? 'model' : 'user',
              parts: [{ text: String(m.text).slice(0, 4000) }],
            }))
        : [];

      const contents = [
        ...safeHistory,
        { role: 'user', parts: [{ text: sanitizedMessage }] },
      ];

      if (wantsStream) {
        const { firstText, iterator } = await openResilientTextStream(ai, {
          contents,
          systemInstruction,
        });

        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        res.flushHeaders?.();

        let emittedAny = false;
        let streamedText = '';
        if (firstText) {
          emittedAny = true;
          streamedText += firstText;
          res.write(`data: ${JSON.stringify({ delta: firstText })}\n\n`);
        }

        try {
          while (true) {
            if (clientClosed) break;
            const nextStep = await iterator.next();
            if (nextStep.done) break;
            const delta = nextStep.value?.text;
            if (delta) {
              emittedAny = true;
              streamedText += delta;
              res.write(`data: ${JSON.stringify({ delta })}\n\n`);
            }
          }
        } catch (midStreamErr) {
          if (!clientClosed && isTransientAiError(midStreamErr)) {
            const continuationContents = streamedText
              ? [
                  ...contents,
                  { role: 'model', parts: [{ text: streamedText }] },
                  {
                    role: 'user',
                    parts: [
                      {
                        text: 'Continue smoothly right where your previous sentence left off without repeating what you already wrote.',
                      },
                    ],
                  },
                ]
              : contents;

            const fallbackStream = await ai.models.generateContentStream({
              model: 'gemini-3.5-flash-lite',
              contents: continuationContents,
              config: { systemInstruction },
            });
            for await (const chunk of fallbackStream) {
              if (clientClosed) break;
              const delta = chunk.text;
              if (delta) {
                emittedAny = true;
                streamedText += delta;
                res.write(`data: ${JSON.stringify({ delta })}\n\n`);
              }
            }
          } else {
            throw midStreamErr;
          }
        }

        if (!clientClosed) {
          if (!emittedAny) {
            res.write(`data: ${JSON.stringify({ error: 'The AI Tutor returned an empty response. Please try again.' })}\n\n`);
          } else {
            res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
          }
          res.end();
        }
        return;
      }

      const response = await runWithRetry(async () => {
        try {
          return await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            },
          });
        } catch (err) {
          if (isTransientAiError(err)) {
            return await ai.models.generateContent({
              model: 'gemini-3.5-flash-lite',
              contents,
              config: { systemInstruction },
            });
          }
          throw err;
        }
      });

      const replyText = response.text?.trim();
      if (!replyText) {
        res.status(502).json({ error: 'The AI Tutor returned an empty response. Please try again.' });
        return;
      }

      res.json({ reply: replyText });
    } catch (err: unknown) {
      console.error('AI Tutor error:', err);
      const { status, message } = formatFriendlyAiError(err);

      if (res.headersSent) {
        if (!clientClosed) {
          res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
          res.end();
        }
      } else {
        res.status(status).json({ error: message });
      }
    }
  });

  app.post('/api/ai/onboarding', requireAuth, async (req: AuthenticatedRequest, res) => {
    const wantsStream = req.body?.stream === true;
    let clientClosed = false;
    req.on('close', () => {
      clientClosed = true;
    });

    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'AI Onboarding requires GEMINI_API_KEY to be configured in Settings > Secrets.',
        });
        return;
      }

      const {
        userMessage = '',
        skipped = false,
        currentQuestionKey = 'preferredName',
        collectedProfile = {},
        skippedKeys = [],
        language = 'en',
        history = [],
        googleName = '',
        availableSubjects = [],
      } = req.body ?? {};

      const validLangCodes = ['en', 'so', 'ar', 'zh', 'ja', 'fr', 'es', 'tr', 'sw'] as const;
      const langNames: Record<string, string> = {
        en: 'English',
        so: 'Somali (Af-Soomaali)',
        ar: 'Arabic (العربية)',
        zh: 'Chinese (中文)',
        ja: 'Japanese (日本語)',
        fr: 'French (Français)',
        es: 'Spanish (Español)',
        tr: 'Turkish (Türkçe)',
        sw: 'Swahili (Kiswahili)',
      };

      const safeLangCode = validLangCodes.includes(language) ? language : 'en';
      const safeGoogleName = typeof googleName === 'string' ? googleName.slice(0, 120).trim() : '';
      const safeUserMessage = typeof userMessage === 'string' ? userMessage.slice(0, 2000).trim() : '';
      const safeCurrentKey = typeof currentQuestionKey === 'string' ? currentQuestionKey.slice(0, 40) : 'preferredName';
      const safeSkippedKeys = Array.isArray(skippedKeys)
        ? skippedKeys.map((k) => String(k).slice(0, 40)).slice(0, 10)
        : [];
      const safeSubjects = Array.isArray(availableSubjects)
        ? availableSubjects.map((s) => String(s).slice(0, 80)).slice(0, 25)
        : [];

      const safeHistory = Array.isArray(history)
        ? history
            .slice(-14)
            .filter(
              (m: unknown): m is { role: string; text: string } =>
                Boolean(m && typeof m === 'object' && 'role' in m && 'text' in m && String((m as { text: unknown }).text).trim())
            )
            .map((m) => ({
              role: m.role === 'model' ? 'model' : 'user',
              parts: [{ text: String(m.text).slice(0, 1000) }],
            }))
        : [];

      const questionOrder = [
        'preferredName',
        'joinReason',
        'learningFocus',
        'interests',
        'preferredLanguage',
        'learningLevel',
        'goals',
      ] as const;

      const sanitizePayload = (parsed: {
        detectedLanguageCode?: string;
        nextQuestionKey?: string;
        suggestedChips?: string[];
        multiSelect?: boolean;
        isComplete?: boolean;
        extracted?: Record<string, unknown>;
      }) => {
        const allowedQuestions = new Set([...questionOrder, 'complete']);
        const normalizedLang = validLangCodes.includes(
          parsed.detectedLanguageCode as (typeof validLangCodes)[number]
        )
          ? (parsed.detectedLanguageCode as (typeof validLangCodes)[number])
          : safeLangCode;

        const ext = (parsed.extracted || {}) as Record<string, unknown>;
        const cleanedExtracted: Record<string, unknown> = {};
        if (typeof ext.preferredName === 'string' && ext.preferredName.trim()) {
          cleanedExtracted.preferredName = ext.preferredName.trim().slice(0, 120);
        }
        if (typeof ext.joinReason === 'string' && ext.joinReason.trim()) {
          cleanedExtracted.joinReason = ext.joinReason.trim().slice(0, 300);
        }
        if (typeof ext.learningFocus === 'string' && ext.learningFocus.trim()) {
          cleanedExtracted.learningFocus = ext.learningFocus.trim().slice(0, 300);
        }
        if (Array.isArray(ext.interests) && ext.interests.length > 0) {
          cleanedExtracted.interests = ext.interests
            .map((s) => String(s).trim().slice(0, 80))
            .filter(Boolean)
            .slice(0, 20);
        }
        if (
          typeof ext.preferredLanguage === 'string' &&
          validLangCodes.includes(ext.preferredLanguage.trim() as (typeof validLangCodes)[number])
        ) {
          cleanedExtracted.preferredLanguage = ext.preferredLanguage.trim();
        }
        if (typeof ext.learningLevel === 'string' && ext.learningLevel.trim()) {
          const lowerLvl = ext.learningLevel.toLowerCase();
          cleanedExtracted.learningLevel = lowerLvl.includes('adv')
            ? 'advanced'
            : lowerLvl.includes('inter')
              ? 'intermediate'
              : lowerLvl.includes('beg')
                ? 'beginner'
                : ext.learningLevel.trim().slice(0, 40);
        }
        if (typeof ext.goals === 'string' && ext.goals.trim()) {
          cleanedExtracted.goals = ext.goals.trim().slice(0, 500);
        }
        if (typeof ext.aiSummary === 'string' && ext.aiSummary.trim()) {
          cleanedExtracted.aiSummary = ext.aiSummary.trim().slice(0, 1000);
        }

        // Compute next uncovered topic fallback if needed
        const mergedForCheck = {
          ...(typeof collectedProfile === 'object' && collectedProfile ? collectedProfile : {}),
          ...cleanedExtracted,
        } as Record<string, unknown>;
        const coveredOrSkipped = new Set<string>([
          ...safeSkippedKeys,
          ...(skipped ? [safeCurrentKey] : []),
        ]);
        const fallbackNext =
          questionOrder.find((key) => {
            if (coveredOrSkipped.has(key)) return false;
            if (key === 'interests') {
              return !Array.isArray(mergedForCheck.interests) || mergedForCheck.interests.length === 0;
            }
            if (key === 'preferredLanguage') {
              return Boolean(
                safeCurrentKey !== 'preferredLanguage' &&
                  typeof mergedForCheck.preferredLanguage !== 'string'
              );
            }
            const v = mergedForCheck[key];
            return typeof v !== 'string' || !v.trim();
          }) || 'complete';

        const normalizedNextKey = allowedQuestions.has(String(parsed.nextQuestionKey))
          ? String(parsed.nextQuestionKey)
          : parsed.isComplete
            ? 'complete'
            : fallbackNext;

        return {
          detectedLanguageCode: normalizedLang,
          nextQuestionKey: normalizedNextKey,
          suggestedChips: Array.isArray(parsed.suggestedChips)
            ? parsed.suggestedChips.map((c) => String(c).trim().slice(0, 60)).filter(Boolean).slice(0, 6)
            : [],
          multiSelect: Boolean(parsed.multiSelect ?? normalizedNextKey === 'interests'),
          isComplete: Boolean(parsed.isComplete || normalizedNextKey === 'complete'),
          extracted: cleanedExtracted,
        };
      };

      const promptTurn =
        safeHistory.length === 0 && !safeUserMessage && !skipped
          ? `Greet the student briefly in ${langNames[safeLangCode] || 'English'} and ask Question 1 (preferredName).`
          : skipped
            ? `[Student skipped "${safeCurrentKey}". Briefly say no problem and ask the next uncovered quick question.]`
            : safeUserMessage;

      const contents = [
        ...safeHistory,
        { role: 'user', parts: [{ text: promptTurn || 'Hello!' }] },
      ];

      if (wantsStream) {
        const streamSystemInstruction = `You are a fast, friendly personal learning guide on SOM LANGUAGE.
Keep onboarding QUICK, natural, and crisp — NEVER write long paragraphs.

7 TOPICS (ask one quick question at a time; skip anything already answered or skipped):
1. preferredName (Google name: "${safeGoogleName || 'Friend'}")
2. joinReason (Why joining SOM LANGUAGE?)
3. learningFocus (What would they like to learn?)
4. interests (Favorite subjects: ${safeSubjects.slice(0, 14).join(', ') || 'Mathematics, Science, Programming, Languages, Technology, AI, Business, Engineering, Art and Design'})
5. preferredLanguage (en, so, ar, zh, ja, fr, es, tr, sw)
6. learningLevel (beginner, intermediate, advanced)
7. goals (Future learning goals?)

STATE:
- Language: ${safeLangCode} (${langNames[safeLangCode] || 'English'})
- Current question: ${safeCurrentKey}
- Skipped now: ${Boolean(skipped)}
- Collected: ${JSON.stringify(collectedProfile).slice(0, 1200)}
- Skipped keys: ${JSON.stringify(safeSkippedKeys)}

STRICT OUTPUT FORMAT (write natural text first, then ---META--- + 1 JSON object):
1. First, write ONLY your short, warm reply (1–2 crisp sentences, ~12–28 words max!) reacting briefly and asking the next quick question in the student's active language (if they write in Somali/Arabic/English/etc., switch immediately!).
2. Immediately on a new line, output exact delimiter:
---META---
3. After ---META---, output ONLY valid minified JSON matching:
{"detectedLanguageCode":"en|so|ar|zh|ja|fr|es|tr|sw","nextQuestionKey":"preferredName|joinReason|learningFocus|interests|preferredLanguage|learningLevel|goals|complete","suggestedChips":["..."],"multiSelect":false,"isComplete":false,"extracted":{"preferredName":"","joinReason":"","learningFocus":"","interests":[],"preferredLanguage":"","learningLevel":"","goals":"","aiSummary":""}}
Omit empty fields in "extracted". Provide 3–4 short localized "suggestedChips" for the next question (empty array when "complete"). Set "multiSelect":true when asking "interests".`;

        const { firstText, iterator } = await openResilientTextStream(ai, {
          contents,
          systemInstruction: streamSystemInstruction,
        });

        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        res.flushHeaders?.();

        const DELIMITER = '---META---';
        let accumulated = '';
        let sentLen = 0;
        let delimiterFound = false;
        let delimiterIdx = -1;

        const handlePiece = (piece: string) => {
          if (!piece) return;
          accumulated += piece;

          if (!delimiterFound) {
            const idx = accumulated.indexOf(DELIMITER);
            if (idx !== -1) {
              delimiterFound = true;
              delimiterIdx = idx;
              const toSend = accumulated.slice(sentLen, idx).replace(/\s+$/, '');
              if (toSend) {
                res.write(`data: ${JSON.stringify({ delta: toSend })}\n\n`);
              }
              sentLen = idx;
            } else {
              const safeEnd = Math.max(sentLen, accumulated.length - (DELIMITER.length + 2));
              if (safeEnd > sentLen) {
                const delta = accumulated.slice(sentLen, safeEnd);
                res.write(`data: ${JSON.stringify({ delta })}\n\n`);
                sentLen = safeEnd;
              }
            }
          }
        };

        handlePiece(firstText);

        while (true) {
          if (clientClosed) break;
          const nextStep = await iterator.next();
          if (nextStep.done) break;
          if (nextStep.value?.text) {
            handlePiece(nextStep.value.text);
          }
        }

        if (!clientClosed) {
          if (!delimiterFound) {
            const leftover = accumulated.slice(sentLen).replace(/\s+$/, '');
            if (leftover) {
              res.write(`data: ${JSON.stringify({ delta: leftover })}\n\n`);
            }
          }

          let parsedMeta: Record<string, unknown> = {};
          if (delimiterFound && delimiterIdx !== -1) {
            const tail = accumulated.slice(delimiterIdx + DELIMITER.length);
            const firstBrace = tail.indexOf('{');
            const lastBrace = tail.lastIndexOf('}');
            if (firstBrace !== -1 && lastBrace > firstBrace) {
              try {
                parsedMeta = JSON.parse(tail.slice(firstBrace, lastBrace + 1)) as Record<string, unknown>;
              } catch {
                parsedMeta = {};
              }
            }
          }

          const cleanMeta = sanitizePayload(parsedMeta);
          res.write(`data: ${JSON.stringify({ done: true, ...cleanMeta })}\n\n`);
          res.end();
        }
        return;
      }

      // Non-streaming JSON fallback
      const jsonSystemInstruction = `You are a fast, friendly personal learning guide on SOM LANGUAGE onboarding a new student with quick conversational questions.
7 topics: preferredName, joinReason, learningFocus, interests, preferredLanguage, learningLevel, goals.
Reply in 1-2 short crisp sentences in the student's language (${langNames[safeLangCode] || 'English'}), extract any answered fields, provide 3-4 short suggestedChips, and pick the next uncovered topic (or "complete").`;

      const onboardingSchema = {
        type: Type.OBJECT,
        properties: {
          reply: { type: Type.STRING },
          detectedLanguageCode: { type: Type.STRING },
          nextQuestionKey: { type: Type.STRING },
          suggestedChips: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          multiSelect: { type: Type.BOOLEAN },
          isComplete: { type: Type.BOOLEAN },
          extracted: {
            type: Type.OBJECT,
            properties: {
              preferredName: { type: Type.STRING },
              joinReason: { type: Type.STRING },
              learningFocus: { type: Type.STRING },
              interests: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              preferredLanguage: { type: Type.STRING },
              learningLevel: { type: Type.STRING },
              goals: { type: Type.STRING },
              aiSummary: { type: Type.STRING },
            },
          },
        },
        required: [
          'reply',
          'detectedLanguageCode',
          'nextQuestionKey',
          'suggestedChips',
          'multiSelect',
          'isComplete',
          'extracted',
        ],
      };

      const response = await runWithRetry(async () => {
        try {
          return await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents,
            config: {
              systemInstruction: jsonSystemInstruction,
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: 'application/json',
              responseSchema: onboardingSchema,
            },
          });
        } catch (err) {
          if (isTransientAiError(err)) {
            return await ai.models.generateContent({
              model: 'gemini-3.5-flash-lite',
              contents,
              config: {
                systemInstruction: jsonSystemInstruction,
                responseMimeType: 'application/json',
                responseSchema: onboardingSchema,
              },
            });
          }
          throw err;
        }
      });

      const rawText = response.text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'The AI onboarding assistant returned an empty response.' });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        reply?: string;
        detectedLanguageCode?: string;
        nextQuestionKey?: string;
        suggestedChips?: string[];
        multiSelect?: boolean;
        isComplete?: boolean;
        extracted?: Record<string, unknown>;
      };

      const cleanMeta = sanitizePayload(parsed);
      res.json({
        reply: String(parsed.reply || '').trim(),
        ...cleanMeta,
      });
    } catch (err: unknown) {
      console.error('AI Onboarding error:', err);
      const { status, message } = formatFriendlyAiError(err);
      if (res.headersSent) {
        if (!clientClosed) {
          res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
          res.end();
        }
      } else {
        res.status(status).json({ error: message });
      }
    }
  });

  app.post('/api/ai/transcribe', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'Voice transcription requires GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      const { audioBase64, mimeType = 'audio/webm', language = 'English' } = req.body ?? {};
      if (typeof audioBase64 !== 'string' || !audioBase64) {
        res.status(400).json({ error: 'Audio payload is required.' });
        return;
      }

      const baseMime = String(mimeType || 'audio/webm').split(';')[0].trim() || 'audio/webm';

      const response = await runWithRetry(() =>
        ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: baseMime,
                  data: audioBase64,
                },
              },
              {
                text: `Transcribe this student voice question accurately in whatever language or Somali dialect is spoken (e.g., Waqooyi, Banaadir, Af-Maay, Mudug/Bari, mixed Somali-English, English, Arabic, or ${String(language).slice(0, 40)}). Return only the exact transcribed speech text, with no commentary.`,
              },
            ],
          },
        })
      );

      res.json({ text: (response.text || '').trim() });
    } catch (err: unknown) {
      console.error('AI Transcribe error:', err);
      const { status, message } = formatFriendlyAiError(err);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/ai/tts', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const ttsAi = getTtsGeminiClient();
      if (!ttsAi) {
        res.status(503).json({
          error: 'AI voice synthesis requires GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }

      const { text, voiceName = 'Kore', language = 'English' } = req.body ?? {};
      if (typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'Text is required for speech generation.' });
        return;
      }

      const cleanText = text
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/https?:\/\/\S+/g, '')
        .replace(/[#*_`>~]/g, '')
        .replace(/\s+/g, ' ')
        .slice(0, 1200)
        .trim();

      if (!cleanText) {
        res.status(400).json({ error: 'No speakable text found.' });
        return;
      }

      const allowedVoices = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);
      const selectedVoice = allowedVoices.has(String(voiceName)) ? String(voiceName) : 'Kore';

      const response = await runWithRetry(() =>
        ttsAi.models.generateContent({
          model: 'gemini-3.8-flash-lite-tts',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: cleanText,
                  speechMetadata: {
                    style: `Warm, clear, encouraging personal teacher Robin (${String(language).slice(0, 30)})`,
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: selectedVoice },
              },
            },
          },
        })
      );

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ error: 'No audio returned by speech model.' });
        return;
      }

      res.json({
        audioBase64: base64Audio,
        mimeType: 'audio/wav',
      });
    } catch (err: unknown) {
      console.error('AI TTS error:', err);
      const { status, message } = formatFriendlyAiError(err);
      res.status(status).json({ error: message });
    }
  });

  // =========================================================
  // Resumable Chunked Video Upload + Media Upload (Super Admin)
  // =========================================================
  app.post('/api/uploads/init', requireSuperAdmin, (req: AuthenticatedRequest, res) => {
    try {
      const { fileName, mimeType, totalSize, totalChunks, fileHash } = req.body ?? {};
      if (typeof fileName !== 'string' || !fileName.trim()) {
        res.status(400).json({ error: 'fileName is required.' });
        return;
      }
      const ext = path.extname(fileName).toLowerCase();
      if (!ALLOWED_UPLOAD_EXTS.has(ext)) {
        res.status(400).json({ error: 'Unsupported file format. Allowed: mp4, webm, mov, mkv, m4v, ogg, pdf, jpg, png, webp.' });
        return;
      }

      // Deterministic uploadId when fileHash is given so interrupted uploads can resume
      const uploadId =
        typeof fileHash === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(fileHash)
          ? fileHash
          : crypto.randomBytes(16).toString('hex');

      const sessionDir = safeConfinedPath(SESSIONS_DIR, uploadId);
      if (!sessionDir) {
        res.status(400).json({ error: 'Invalid upload identifier.' });
        return;
      }
      fs.mkdirSync(sessionDir, { recursive: true });

      const metaPath = path.join(sessionDir, 'meta.json');
      if (!fs.existsSync(metaPath)) {
        fs.writeFileSync(
          metaPath,
          JSON.stringify({
            uploadId,
            originalName: path.basename(fileName).slice(0, 200),
            ext,
            mimeType: typeof mimeType === 'string' ? mimeType : MIME_BY_EXT[ext] || 'application/octet-stream',
            totalSize: Number(totalSize) || 0,
            totalChunks: Number(totalChunks) || 1,
            createdAt: Date.now(),
          })
        );
      }

      const existingChunks = fs
        .readdirSync(sessionDir)
        .filter((f) => f.startsWith('chunk_'))
        .map((f) => Number(f.replace('chunk_', '')))
        .filter((n) => Number.isInteger(n));

      res.json({ uploadId, uploadedChunks: existingChunks });
    } catch (err: unknown) {
      console.error('Upload init error:', err);
      res.status(500).json({ error: 'Failed to initialize upload.' });
    }
  });

  app.put('/api/uploads/chunk/:uploadId/:chunkIndex', requireSuperAdmin, (req: AuthenticatedRequest, res) => {
    try {
      const uploadId = String(req.params.uploadId || '');
      const chunkIndex = Number(req.params.chunkIndex);
      if (!/^[a-zA-Z0-9_-]{8,64}$/.test(uploadId) || !Number.isInteger(chunkIndex) || chunkIndex < 0) {
        res.status(400).json({ error: 'Invalid upload chunk parameters.' });
        return;
      }

      const sessionDir = safeConfinedPath(SESSIONS_DIR, uploadId);
      if (!sessionDir || !fs.existsSync(sessionDir)) {
        res.status(404).json({ error: 'Upload session not found.' });
        return;
      }

      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'Empty chunk payload.' });
        return;
      }

      const chunkPath = path.join(sessionDir, `chunk_${chunkIndex}`);
      fs.writeFileSync(chunkPath, req.body);
      res.json({ received: true, chunkIndex, bytes: req.body.length });
    } catch (err: unknown) {
      console.error('Chunk upload error:', err);
      res.status(500).json({ error: 'Failed to store chunk.' });
    }
  });

  app.post('/api/uploads/complete/:uploadId', requireSuperAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const uploadId = String(req.params.uploadId || '');
      if (!/^[a-zA-Z0-9_-]{8,64}$/.test(uploadId)) {
        res.status(400).json({ error: 'Invalid uploadId.' });
        return;
      }

      const sessionDir = safeConfinedPath(SESSIONS_DIR, uploadId);
      if (!sessionDir || !fs.existsSync(sessionDir)) {
        res.status(404).json({ error: 'Upload session not found.' });
        return;
      }

      const metaPath = path.join(sessionDir, 'meta.json');
      if (!fs.existsSync(metaPath)) {
        res.status(404).json({ error: 'Upload metadata missing. Please restart the upload.' });
        return;
      }
      let meta: {
        originalName: string;
        ext: string;
        mimeType: string;
        totalChunks: number;
      };
      try {
        meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
      } catch {
        res.status(400).json({ error: 'Upload session metadata is invalid. Please retry the upload.' });
        return;
      }

      const safeFilename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${meta.ext}`;
      const outputPath = safeConfinedPath(MEDIA_DIR, safeFilename);
      if (!outputPath) {
        res.status(500).json({ error: 'Failed to resolve destination path.' });
        return;
      }

      const writeStream = fs.createWriteStream(outputPath);
      for (let i = 0; i < meta.totalChunks; i++) {
        const chunkPath = path.join(sessionDir, `chunk_${i}`);
        if (!fs.existsSync(chunkPath)) {
          writeStream.close();
          if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
          res.status(400).json({ error: `Missing chunk ${i}. Please resume upload.` });
          return;
        }
        const buf = fs.readFileSync(chunkPath);
        writeStream.write(buf);
      }
      await new Promise<void>((resolve, reject) => {
        writeStream.on('finish', resolve);
        writeStream.on('error', reject);
        writeStream.end();
      });

      const stat = fs.statSync(outputPath);
      fs.rmSync(sessionDir, { recursive: true, force: true });

      res.json({
        fileName: safeFilename,
        originalName: meta.originalName,
        url: `/api/media/${safeFilename}`,
        mimeType: meta.mimeType,
        sizeBytes: stat.size,
      });
    } catch (err: unknown) {
      console.error('Upload complete error:', err);
      res.status(500).json({ error: 'Failed to finalize uploaded file.' });
    }
  });

  app.post('/api/uploads/file', requireSuperAdmin, (req: AuthenticatedRequest, res) => {
    uploadSingle.single('file')(req, res, (err: unknown) => {
      if (err) {
        const msg = err instanceof Error ? err.message : 'File upload validation failed.';
        res.status(400).json({ error: msg });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'No file uploaded.' });
        return;
      }
      const ext = path.extname(req.file.filename).toLowerCase();
      res.json({
        fileName: req.file.filename,
        originalName: req.file.originalname,
        url: `/api/media/${req.file.filename}`,
        mimeType: req.file.mimetype || MIME_BY_EXT[ext] || 'application/octet-stream',
        sizeBytes: req.file.size,
      });
    });
  });

  app.delete('/api/media/:filename', requireSuperAdmin, (req: AuthenticatedRequest, res) => {
    const filename = String(req.params.filename || '');
    const targetPath = safeConfinedPath(MEDIA_DIR, filename);
    if (!targetPath) {
      res.status(400).json({ error: 'Invalid filename.' });
      return;
    }
    if (fs.existsSync(targetPath)) {
      fs.unlinkSync(targetPath);
    }
    res.json({ deleted: true });
  });

  // HTTP 206 Partial Content streaming for uploaded videos, PDFs, and thumbnails
  app.get('/api/media/:filename', (req, res) => {
    const filename = String(req.params.filename || '');
    const filePath = safeConfinedPath(MEDIA_DIR, filename);
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Media file not found.' });
      return;
    }

    const stat = fs.statSync(filePath);
    const fileSize = stat.size;
    const ext = path.extname(filename).toLowerCase();
    const contentType = MIME_BY_EXT[ext] || 'application/octet-stream';
    const range = req.headers.range;

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : Math.min(start + 2 * 1024 * 1024, fileSize - 1);
      if (isNaN(start) || start >= fileSize || end >= fileSize || start > end) {
        res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
        return;
      }
      const chunkSize = end - start + 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunkSize,
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=86400',
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
    } else {
      res.writeHead(200, {
        'Content-Length': fileSize,
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'public, max-age=86400',
      });
      fs.createReadStream(filePath).pipe(res);
    }
  });

  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api/')) {
      next(err);
      return;
    }
    const status =
      typeof (err as { status?: number })?.status === 'number'
        ? (err as { status: number }).status
        : 500;
    const message =
      status === 413
        ? 'The uploaded payload is too large. Please use a smaller file.'
        : err instanceof Error
          ? err.message
          : 'Unexpected server error.';
    if (!res.headersSent) {
      res.status(status).json({ error: message });
    }
  });

  // =========================================================
  // Vite / Static Frontend Serving
  // =========================================================
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SOM LANGUAGE server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server error:', err);
  process.exit(1);
});
