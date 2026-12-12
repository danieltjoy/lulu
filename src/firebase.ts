/// <reference types="vite/client" />
import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';
import devFirebaseConfig from '../firebase-applet-config.json';
import { selectFrontendFirebaseConfig } from './utils/firebaseEnv.ts';

const isViteProdBuild =
  typeof import.meta !== 'undefined' &&
  typeof import.meta.env === 'object' &&
  import.meta.env.PROD === true;

const firebaseConfig = selectFrontendFirebaseConfig({
  runtimeConfig:
    typeof window !== 'undefined' ? window.__LULLABY_FIREBASE_CONFIG__ : undefined,
  viteEnv:
    typeof import.meta !== 'undefined' && typeof import.meta.env === 'object'
      ? (import.meta.env as unknown as Record<string, unknown>)
      : undefined,
  processEnv: typeof process !== 'undefined' ? process.env : undefined,
  devFallbackConfig: isViteProdBuild ? undefined : devFirebaseConfig,
});

export const app = initializeApp({
  apiKey: firebaseConfig.apiKey,
  authDomain: firebaseConfig.authDomain,
  projectId: firebaseConfig.projectId,
  appId: firebaseConfig.appId,
  ...(firebaseConfig.storageBucket ? { storageBucket: firebaseConfig.storageBucket } : {}),
  ...(firebaseConfig.messagingSenderId
    ? { messagingSenderId: firebaseConfig.messagingSenderId }
    : {}),
  ...(firebaseConfig.measurementId ? { measurementId: firebaseConfig.measurementId } : {}),
});
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId); /* CRITICAL: The app will break without this line */
export const auth = getAuth(app);

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if(error instanceof Error && error.message.includes('the client is offline')) {
      console.error("Please check your Firebase configuration.");
    }
  }
}
testConnection();
