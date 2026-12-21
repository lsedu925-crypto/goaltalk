import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

// Audio transcription and TTS require v1beta (SDK 3.0+ defaults to v1).
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

const ALLOWED_VOICES = new Set(['Kore', 'Puck', 'Zephyr', 'Fenrir']);

const VOICE_PROFILES: Record<string, { name: string; role: string; style: string }> = {
  Kore: {
    name: 'Ms. Clara',
    role: 'Warm elementary English teacher',
    style: 'Warm, gentle, clear, encouraging elementary school English teacher speaking at a friendly pace',
  },
  Puck: {
    name: 'Coach Liam',
    role: 'Energetic youth soccer coach',
    style: 'Upbeat, energetic, supportive youth soccer coach speaking clearly with bright enthusiasm',
  },
  Zephyr: {
    name: 'Ms. Maya',
    role: 'Friendly mentor and teammate buddy',
    style: 'Friendly, cheerful, approachable young English mentor speaking clearly and naturally',
  },
  Fenrir: {
    name: 'Coach Marcus',
    role: 'Steady European academy head coach',
    style: 'Calm, encouraging, confident European youth football academy coach speaking clearly and warmly',
  },
};

const LEVEL_GUIDES: Record<number, string> = {
  1: 'Elementary grades 2-3 textbook level (very short, simple sentences of 4-7 words, basic words like hello, like, want, pass, here, good, yes, no, water, sorry).',
  2: 'Elementary grades 3-4 level (simple everyday sentences of 6-10 words, polite requests with can I / please, simple questions and feelings).',
  3: 'Elementary grades 4-5 level (practical multi-word expressions, simple past/future, giving short reasons with because, soccer tactics words like press, cover, switch, mark).',
  4: 'Elementary grade 6+ real-world abroad level (natural friendly dialogue, two short sentences connected smoothly, expressing opinions, goals, game reflection, polite problem-solving).',
};

function safeJsonParse<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1)) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

function getApiErrorStatus(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED')) {
    return { status: 403, message: 'AI 연결 설정을 확인해 주세요. (Settings > Secrets)' };
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return { status: 429, message: '요청이 잠시 많아요. 몇 초 뒤에 다시 시도해 주세요.' };
  }
  return { status: 500, message: '응답을 불러오는 중 문제가 생겼어요. 다시 시도해 주세요.' };
}

function clampText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input.trim().slice(0, maxLen);
}

interface IncomingTurn {
  role: 'teacher' | 'student';
  text: string;
}

function sanitizeHistory(raw: unknown): IncomingTurn[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(-16)
    .filter((item): item is IncomingTurn => {
      return (
        Boolean(item) &&
        typeof item === 'object' &&
        (item.role === 'teacher' || item.role === 'student') &&
        typeof item.text === 'string' &&
        item.text.trim().length > 0
      );
    })
    .map((item) => ({
      role: item.role,
      text: item.text.trim().slice(0, 500),
    }));
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // 1) AI Teacher / Coach Roleplay & Level-Up Test Turn
  app.post('/api/chat', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const mode = req.body?.mode === 'test' ? 'test' : 'roleplay';
    const track = req.body?.track === 'soccer' ? 'soccer' : 'daily';
    const level = Math.min(4, Math.max(1, Number(req.body?.level) || 1));
    const voiceId = ALLOWED_VOICES.has(req.body?.voiceId) ? req.body.voiceId : 'Kore';
    const scenarioTitle = clampText(req.body?.scenarioTitle, 100) || 'English Practice';
    const scenarioRole = clampText(req.body?.scenarioRole, 200) || 'friendly English partner';
    const scenarioGoal = clampText(req.body?.scenarioGoal, 200) || 'practice natural conversation';
    const nickname = clampText(req.body?.nickname, 30) || 'Donghyun';
    const keyPhrases = Array.isArray(req.body?.keyPhrases)
      ? req.body.keyPhrases.slice(0, 8).map((p: unknown) => clampText(p, 120)).filter(Boolean)
      : [];
    const history = sanitizeHistory(req.body?.history);
    const userMessage = clampText(req.body?.userMessage, 400);
    const isStart = Boolean(req.body?.isStart);

    const voiceInfo = VOICE_PROFILES[voiceId] || VOICE_PROFILES.Kore;
    const levelGuide = LEVEL_GUIDES[level] || LEVEL_GUIDES[1];

    const systemInstruction = [
      `You are ${voiceInfo.name}, a ${voiceInfo.role} helping a 6th-grade Korean youth soccer player (nickname: "${nickname}") who plans to live and play soccer abroad.`,
      `Track: ${track === 'soccer' ? 'Real Soccer English (coach, teammates, dorm, tactics, matches)' : 'Real Daily Life English (greetings, school, cafe, travel, friends)'}.`,
      `Scenario: ${scenarioTitle}. Your character role: ${scenarioRole}. Learning goal: ${scenarioGoal}.`,
      `Difficulty Level ${level}/4: ${levelGuide}`,
      `Mode: ${mode === 'test' ? 'Friendly Level-Up Speaking Test (ask one clear question at a time to check if the student can use key expressions naturally; do NOT give the test grade yet).' : 'Interactive Roleplay Practice (keep the scene lively, praise effort briefly, and nudge the student smoothly to speak next).' }`,
      keyPhrases.length > 0 ? `Useful expressions for this stage: ${keyPhrases.join(' | ')}` : '',
      `Rules:`,
      `- Keep your "reply" in natural, encouraging English suited to Level ${level}. Maximum 1-2 short sentences.`,
      `- Never break character or talk about AI.`,
      `- Provide "koreanMeaning": accurate, natural Korean translation of your English reply.`,
      `- Provide "tip": a short, friendly 1-sentence Korean tip (gentle praise if the student spoke well, or a super easy expression/grammar hint). On the very first turn, give a warm 1-sentence mission tip.`,
      `- Provide "suggestions": exactly 3 short, natural English sentences the student could say next (with Korean meaning inside "ko").`,
      `- Set "readyToFinish": true if mode is "test" and the student has replied at least 3 times, otherwise false.`,
      `Return valid JSON matching the requested schema.`,
    ]
      .filter(Boolean)
      .join('\n');

    const transcriptText = history
      .map((turn) => `${turn.role === 'teacher' ? voiceInfo.name : nickname}: ${turn.text}`)
      .join('\n');

    const promptText = isStart
      ? `Start the ${mode === 'test' ? 'level-up conversation test' : 'roleplay scene'} warmly in character. Greet ${nickname} and invite them to reply.`
      : `Conversation so far:\n${transcriptText}\n\n${nickname} just said: "${userMessage}"\nRespond naturally in character and encourage ${nickname}.`;

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: systemInstruction,
        input: promptText,
        store: false,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: { type: 'string' },
              koreanMeaning: { type: 'string' },
              tip: { type: 'string' },
              readyToFinish: { type: 'boolean' },
              suggestions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    en: { type: 'string' },
                    ko: { type: 'string' },
                  },
                  required: ['en', 'ko'],
                },
              },
            },
            required: ['reply', 'koreanMeaning', 'tip', 'readyToFinish', 'suggestions'],
          },
        },
      });

      const parsed = safeJsonParse(interaction.output_text, {
        reply: `Hi ${nickname}! Let's practice together. Are you ready?`,
        koreanMeaning: `안녕 ${nickname}! 같이 연습해 보자. 준비됐니?`,
        tip: '먼저 편하게 영어로 한 문장 말해 보세요!',
        readyToFinish: false,
        suggestions: [
          { en: "Yes, I'm ready!", ko: '네, 준비됐어요!' },
          { en: 'Nice to meet you.', ko: '만나서 반가워요.' },
          { en: "Let's start!", ko: '시작해요!' },
        ],
      });

      res.json({
        reply: parsed.reply,
        koreanMeaning: parsed.koreanMeaning,
        tip: parsed.tip,
        readyToFinish: Boolean(parsed.readyToFinish),
        suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions.slice(0, 3) : [],
      });
    } catch (err) {
      const mapped = getApiErrorStatus(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 2) Level-Up Conversation Test Evaluation (Detailed Korean Praise + Weak Points)
  app.post('/api/evaluate', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const track = req.body?.track === 'soccer' ? 'soccer' : 'daily';
    const level = Math.min(4, Math.max(1, Number(req.body?.level) || 1));
    const voiceId = ALLOWED_VOICES.has(req.body?.voiceId) ? req.body.voiceId : 'Kore';
    const nickname = clampText(req.body?.nickname, 30) || 'Donghyun';
    const scenarioTitle = clampText(req.body?.scenarioTitle, 100) || 'Level Test';
    const history = sanitizeHistory(req.body?.history);

    if (history.filter((t) => t.role === 'student').length === 0) {
      res.status(400).json({ error: '최소 한 번 이상 영어로 대답한 뒤에 결과를 받을 수 있어요.' });
      return;
    }

    const voiceInfo = VOICE_PROFILES[voiceId] || VOICE_PROFILES.Kore;
    const transcript = history
      .map((turn) => `${turn.role === 'teacher' ? voiceInfo.name : nickname}: ${turn.text}`)
      .join('\n');

    const systemInstruction = [
      `You are ${voiceInfo.name}, a warm, deeply encouraging English teacher/coach evaluating a 6th-grade Korean youth soccer player (${nickname}) after a Level ${level} (${track === 'soccer' ? 'Soccer English' : 'Daily Life English'}) conversation test on "${scenarioTitle}".`,
      `Write all feedback sections in friendly, easy-to-understand Korean for an elementary 6th grader (avoid scary academic jargon).`,
      `Be generous and specific with praise about:`,
      `1. "praiseEffort": 구체적으로 어떤 노력(끝까지 답하려 한 태도, 질문 이해, 자신감 등)이 훌륭했는지 칭찬해 주세요.`,
      `2. "praiseGrowth": 대화 속에서 잘 사용한 영어 표현, 어휘, 문장 완성도 등 실력이 늘어난 부분을 콕 집어 칭찬해 주세요.`,
      `3. "weakSummary": 어떤 표현이나 문법/발화 부분을 어려워했고 보완하면 좋을지 쉽고 다정하게 정리해 주세요.`,
      `4. "weakFixes": 1~4 items formatted as "학생이 말하거나 아쉬웠던 표현 -> 더 자연스러운 영어 표현 (짧은 한국어 이유)"`,
      `5. "practicePhrases": 3 short, super useful English phrases to practice next, formatted as "English phrase — 한국어 뜻"`,
      `6. "teacherClosing": 따뜻한 영어 응원 한마디와 한국어 해석.`,
      `Set "passed" to true if the student communicated the main idea across turns (be encouraging: score >= 65 passes). If the student barely answered or had major misunderstandings, set passed=false with score 45-64 and super warm encouragement to retry.`,
      `Return valid JSON matching the schema.`,
    ].join('\n');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: systemInstruction,
        input: `Here is the level test conversation transcript:\n\n${transcript}\n\nEvaluate ${nickname}'s performance now.`,
        store: false,
        generation_config: { thinking_level: 'medium' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              passed: { type: 'boolean' },
              score: { type: 'integer' },
              stars: { type: 'integer' },
              praiseEffort: { type: 'string' },
              praiseGrowth: { type: 'string' },
              weakSummary: { type: 'string' },
              weakFixes: {
                type: 'array',
                items: { type: 'string' },
              },
              practicePhrases: {
                type: 'array',
                items: { type: 'string' },
              },
              teacherClosing: { type: 'string' },
            },
            required: [
              'passed',
              'score',
              'stars',
              'praiseEffort',
              'praiseGrowth',
              'weakSummary',
              'weakFixes',
              'practicePhrases',
              'teacherClosing',
            ],
          },
        },
      });

      const parsed = safeJsonParse(interaction.output_text, {
        passed: true,
        score: 80,
        stars: 2,
        praiseEffort: '어려운 질문에도 포기하지 않고 끝까지 영어로 대답하려는 태도가 정말 멋졌어요!',
        praiseGrowth: '상대방의 말을 이해하고 핵심 단어를 잘 이어 말한 부분이 눈에 띄게 좋아졌어요.',
        weakSummary: '조금 더 긴 완전한 문장으로 답하는 연습을 하면 훨씬 자연스러워질 거예요.',
        weakFixes: ['짧은 단어로만 답하기 -> 완전한 한 문장으로 말해 보기 (예: Yes, I like soccer.)'],
        practicePhrases: [
          'Yes, I got it! — 네, 이해했어요!',
          'Can you say that again? — 다시 한번 말해 주실 수 있나요?',
          "Let's do our best! — 최선을 다해 봐요!",
        ],
        teacherClosing: "Great effort today! You're getting better every day. — 오늘 정말 수고했어요! 매일 더 좋아지고 있어요.",
      });

      const score = Math.min(100, Math.max(0, Math.round(Number(parsed.score) || 75)));
      const stars = Math.min(3, Math.max(1, Math.round(Number(parsed.stars) || (score >= 85 ? 3 : score >= 70 ? 2 : 1))));

      res.json({
        passed: Boolean(parsed.passed),
        score,
        stars,
        teacherName: voiceInfo.name,
        praiseEffort: clampText(parsed.praiseEffort, 580),
        praiseGrowth: clampText(parsed.praiseGrowth, 580),
        weakSummary: clampText(parsed.weakSummary, 780),
        weakFixes: Array.isArray(parsed.weakFixes)
          ? parsed.weakFixes.slice(0, 6).map((s: unknown) => clampText(s, 220)).filter(Boolean)
          : [],
        practicePhrases: Array.isArray(parsed.practicePhrases)
          ? parsed.practicePhrases.slice(0, 6).map((s: unknown) => clampText(s, 220)).filter(Boolean)
          : [],
        teacherClosing: clampText(parsed.teacherClosing, 380),
      });
    } catch (err) {
      const mapped = getApiErrorStatus(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 3) Gemini TTS Teacher / Coach Voice Playback (4 Selectable Voices)
  app.post('/api/tts', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const text = clampText(req.body?.text, 500);
    const voiceId = ALLOWED_VOICES.has(req.body?.voiceId) ? req.body.voiceId : 'Kore';
    const slow = Boolean(req.body?.slow);

    if (!text) {
      res.status(400).json({ error: '읽을 문장을 입력해 주세요.' });
      return;
    }

    const voiceInfo = VOICE_PROFILES[voiceId] || VOICE_PROFILES.Kore;
    const style = slow
      ? `${voiceInfo.style}, speaking slowly and extra clearly for an English learner`
      : voiceInfo.style;

    try {
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text,
            annotations: [
              {
                type: 'speech_metadata',
                style,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'en-US',
              voice: voiceId,
            },
          ],
        },
        store: false,
      });

      const audioData = interaction.output_audio?.data;
      if (!audioData) {
        res.status(502).json({ error: '음성 데이터를 생성하지 못했어요.' });
        return;
      }

      res.json({
        audioBase64: audioData,
        mimeType: 'audio/wav',
        voiceId,
      });
    } catch (err) {
      const mapped = getApiErrorStatus(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 4) Gemini Audio Transcription for Student Microphone Speech
  app.post('/api/transcribe', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
      return;
    }

    const audioBase64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64 : '';
    const mimeType = clampText(req.body?.mimeType, 60) || 'audio/webm';

    if (!audioBase64 || audioBase64.length > 8_000_000) {
      res.status(400).json({ error: '녹음된 음성을 확인해 주세요.' });
      return;
    }

    try {
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: audioBase64,
            mime_type: mimeType,
          },
          {
            type: 'text',
            text: 'Transcribe the student speaking English accurately. Output only the spoken English text with simple punctuation. If nothing clear was spoken, output an empty string.',
          },
        ],
        store: false,
      });

      res.json({
        text: (interaction.output_text || '').trim(),
      });
    } catch (err) {
      const mapped = getApiErrorStatus(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // Mount Vite middleware in dev, static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GoalTalk server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
