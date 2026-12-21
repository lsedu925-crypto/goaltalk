import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  addDoc,
  collection,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { StudentProfile, TestEvaluationReport, TrackId, VoiceId } from '../types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export { onAuthStateChanged, type User };

export async function signInWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider);
  return cred.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

const VALID_VOICES = new Set<VoiceId>(['Kore', 'Puck', 'Zephyr', 'Fenrir']);

function sanitizeVoice(v: unknown): VoiceId {
  return typeof v === 'string' && VALID_VOICES.has(v as VoiceId) ? (v as VoiceId) : 'Puck';
}

function clampStr(v: string, maxLen: number, fallback = ' '): string {
  const s = (v || '').trim().slice(0, maxLen);
  return s.length > 0 ? s : fallback;
}

export async function loadOrCreateProfile(
  uid: string,
  fallbackNickname: string
): Promise<StudentProfile> {
  const path = `profiles/${uid}`;
  try {
    const ref = doc(db, 'profiles', uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        userId: uid,
        nickname: typeof data.nickname === 'string' ? data.nickname : fallbackNickname,
        selectedVoice: sanitizeVoice(data.selectedVoice),
        dailyUnlockedLevel: Math.min(4, Math.max(1, Number(data.dailyUnlockedLevel) || 1)),
        soccerUnlockedLevel: Math.min(4, Math.max(1, Number(data.soccerUnlockedLevel) || 1)),
        completedScenarios: Array.isArray(data.completedScenarios)
          ? data.completedScenarios.filter((x): x is string => typeof x === 'string').slice(0, 40)
          : [],
        totalSessions: Math.max(0, Number(data.totalSessions) || 0),
      };
    }

    const safeNick = clampStr(fallbackNickname, 40, '동현');
    const created: StudentProfile = {
      userId: uid,
      nickname: safeNick,
      selectedVoice: 'Puck',
      dailyUnlockedLevel: 1,
      soccerUnlockedLevel: 1,
      completedScenarios: [],
      totalSessions: 0,
    };
    await setDoc(ref, {
      ...created,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateProfileVoice(uid: string, voice: VoiceId): Promise<void> {
  const path = `profiles/${uid}`;
  try {
    await updateDoc(doc(db, 'profiles', uid), {
      selectedVoice: sanitizeVoice(voice),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateProfileNickname(uid: string, nickname: string): Promise<void> {
  const path = `profiles/${uid}`;
  try {
    await updateDoc(doc(db, 'profiles', uid), {
      nickname: clampStr(nickname, 40, '동현'),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateProfileCompletedScenario(
  uid: string,
  completedScenarios: string[],
  totalSessions: number
): Promise<void> {
  const path = `profiles/${uid}`;
  try {
    await updateDoc(doc(db, 'profiles', uid), {
      completedScenarios: completedScenarios.slice(0, 40),
      totalSessions: Math.max(0, Math.min(100000, Math.round(totalSessions))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateProfileUnlockedLevel(
  uid: string,
  track: TrackId,
  newLevel: number
): Promise<void> {
  const path = `profiles/${uid}`;
  const clamped = Math.min(4, Math.max(1, Math.round(newLevel)));
  try {
    const field = track === 'daily' ? 'dailyUnlockedLevel' : 'soccerUnlockedLevel';
    await updateDoc(doc(db, 'profiles', uid), {
      [field]: clamped,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveTestReport(
  uid: string,
  report: Omit<TestEvaluationReport, 'id' | 'createdAtMs'>
): Promise<string> {
  const path = 'testReports';
  try {
    const payload = {
      ownerId: uid,
      track: report.track === 'soccer' ? 'soccer' : 'daily',
      level: Math.min(4, Math.max(1, Math.round(report.level))),
      passed: Boolean(report.passed),
      score: Math.min(100, Math.max(0, Math.round(report.score))),
      stars: Math.min(3, Math.max(1, Math.round(report.stars))),
      teacherName: clampStr(report.teacherName, 40, 'Teacher'),
      praiseEffort: clampStr(report.praiseEffort, 600, '끝까지 도전했어요!'),
      praiseGrowth: clampStr(report.praiseGrowth, 600, '영어로 잘 대답했어요!'),
      weakSummary: clampStr(report.weakSummary, 800, '계속 연습해 보아요!'),
      weakFixes: (report.weakFixes || [])
        .map((s) => clampStr(s, 240))
        .filter((s) => s.trim().length > 0)
        .slice(0, 6),
      practicePhrases: (report.practicePhrases || [])
        .map((s) => clampStr(s, 240))
        .filter((s) => s.trim().length > 0)
        .slice(0, 6),
      teacherClosing: clampStr(report.teacherClosing, 400, 'Great job!'),
      createdAt: serverTimestamp(),
    };
    const ref = await addDoc(collection(db, path), payload);
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function loadTestReports(uid: string): Promise<TestEvaluationReport[]> {
  const path = 'testReports';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const ts = data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now();
      return {
        id: d.id,
        track: data.track === 'soccer' ? 'soccer' : 'daily',
        level: Math.min(4, Math.max(1, Number(data.level) || 1)) as 1 | 2 | 3 | 4,
        passed: Boolean(data.passed),
        score: Number(data.score) || 0,
        stars: Number(data.stars) || 1,
        teacherName: String(data.teacherName || 'Teacher'),
        praiseEffort: String(data.praiseEffort || ''),
        praiseGrowth: String(data.praiseGrowth || ''),
        weakSummary: String(data.weakSummary || ''),
        weakFixes: Array.isArray(data.weakFixes) ? data.weakFixes.map(String) : [],
        practicePhrases: Array.isArray(data.practicePhrases) ? data.practicePhrases.map(String) : [],
        teacherClosing: String(data.teacherClosing || ''),
        createdAtMs: ts,
      };
    });
  } catch (error) {
    // Gracefully fallback if index isn't ready yet by ordering client-side
    try {
      const qFallback = query(collection(db, path), where('ownerId', '==', uid), limit(30));
      const snap = await getDocs(qFallback);
      return snap.docs
        .map((d) => {
          const data = d.data();
          const ts = data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : Date.now();
          return {
            id: d.id,
            track: (data.track === 'soccer' ? 'soccer' : 'daily') as TrackId,
            level: Math.min(4, Math.max(1, Number(data.level) || 1)) as 1 | 2 | 3 | 4,
            passed: Boolean(data.passed),
            score: Number(data.score) || 0,
            stars: Number(data.stars) || 1,
            teacherName: String(data.teacherName || 'Teacher'),
            praiseEffort: String(data.praiseEffort || ''),
            praiseGrowth: String(data.praiseGrowth || ''),
            weakSummary: String(data.weakSummary || ''),
            weakFixes: Array.isArray(data.weakFixes) ? data.weakFixes.map(String) : [],
            practicePhrases: Array.isArray(data.practicePhrases) ? data.practicePhrases.map(String) : [],
            teacherClosing: String(data.teacherClosing || ''),
            createdAtMs: ts,
          };
        })
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
    } catch (innerError) {
      handleFirestoreError(innerError, OperationType.LIST, path);
    }
  }
}
