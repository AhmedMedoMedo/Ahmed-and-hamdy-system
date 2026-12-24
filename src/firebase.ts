import { initializeApp } from 'firebase/app';
import { 
  getFirestore, 
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc, 
  getDocFromServer,
  type Firestore 
} from 'firebase/firestore';
import { 
  getAuth, 
  GoogleAuthProvider, 
  signInWithPopup, 
  signInWithRedirect,
  getRedirectResult,
  signInAnonymously,
  signOut as fbSignOut, 
  onAuthStateChanged,
  type User 
} from 'firebase/auth';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

let dbInstance: Firestore;
try {
  dbInstance = initializeFirestore(
    app,
    {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager()
      }),
      experimentalAutoDetectLongPolling: true,
      experimentalLongPollingOptions: {
        timeoutSeconds: 20,
      },
    },
    firebaseConfig.firestoreDatabaseId
  );
} catch (error) {
  console.warn("Failed to initialize Firestore with persistent cache, falling back to memory cache:", error);
  try {
    dbInstance = initializeFirestore(
      app,
      {
        localCache: memoryLocalCache(),
        experimentalAutoDetectLongPolling: true,
        experimentalLongPollingOptions: {
          timeoutSeconds: 20,
        },
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    dbInstance = getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = dbInstance;
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export const SMARTSCANNER_STORE_ID = 'smartscanner_main_store';

let authReadyPromise: Promise<User | null> | null = null;

export async function ensureFirebaseAuth(): Promise<User | null> {
  if (auth.currentUser) {
    return auth.currentUser;
  }

  if (authReadyPromise) {
    return authReadyPromise;
  }

  authReadyPromise = new Promise<User | null>((resolve) => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      unsubscribe();
      if (user) {
        resolve(user);
        return;
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        resolve(null);
        return;
      }
      try {
        const cred = await signInAnonymously(auth);
        resolve(cred.user);
      } catch (err) {
        console.warn("Anonymous auth initialization warning:", err);
        resolve(null);
      }
    });
  }).finally(() => {
    authReadyPromise = null;
  });

  return authReadyPromise;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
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

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let activeConnectionCheck: Promise<boolean> | null = null;

export async function testConnection(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return false;
  }
  if (activeConnectionCheck) {
    return activeConnectionCheck;
  }

  activeConnectionCheck = (async () => {
    try {
      const user = await ensureFirebaseAuth();
      if (!user) {
        return false;
      }
      await getDocFromServer(doc(db, 'test', 'connection'));
      return true;
    } catch (error) {
      const err = error as { code?: string; message?: string };
      if (
        err?.code === 'unavailable' ||
        (err?.message && (err.message.includes('the client is offline') || err.message.includes('unavailable')))
      ) {
        console.warn("Firestore client is offline or unavailable, operating in offline mode until reconnected.");
        return false;
      }
      // Return true even if document doesn't exist; connecting to server succeeded
      return true;
    }
  })().finally(() => {
    activeConnectionCheck = null;
  });

  return activeConnectionCheck;
}

export async function signInWithGoogle(): Promise<User> {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (err: unknown) {
    const error = err as { code?: string; message?: string };
    if (error?.code === 'auth/popup-blocked') {
      console.warn("Popup blocked, initiating redirect sign-in...");
      await signInWithRedirect(auth, googleProvider);
      throw new Error('REDIRECT_INITIATED');
    }
    console.error("Sign in error:", err);
    throw err;
  }
}

export async function signInWithGoogleRedirect(): Promise<void> {
  await signInWithRedirect(auth, googleProvider);
}

export async function signInAnonymouslyUser(): Promise<User> {
  try {
    const result = await signInAnonymously(auth);
    return result.user;
  } catch (err) {
    console.error("Anonymous sign in error:", err);
    throw err;
  }
}

export async function checkRedirectResult(): Promise<User | null> {
  try {
    const result = await getRedirectResult(auth);
    return result?.user || null;
  } catch (err) {
    console.error("Redirect result error:", err);
    return null;
  }
}

export async function logOut(): Promise<void> {
  await fbSignOut(auth);
}

export { onAuthStateChanged, type User };
