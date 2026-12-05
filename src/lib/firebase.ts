import { initializeApp, getApps } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import defaultFirebaseConfig from '../../firebase-applet-config.json';

const customProjectId = import.meta.env.VITE_FIREBASE_PROJECT_ID;
const customApiKey = import.meta.env.VITE_FIREBASE_API_KEY;
const customAppId = import.meta.env.VITE_FIREBASE_APP_ID;

const useCustomFirebase = Boolean(customProjectId && customApiKey && customAppId);

const firebaseConfig = useCustomFirebase
  ? {
      apiKey: customApiKey,
      authDomain:
        import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ||
        `${customProjectId}.firebaseapp.com`,
      projectId: customProjectId,
      ...(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET
        ? { storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET }
        : {}),
      ...(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID
        ? { messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID }
        : {}),
      appId: customAppId,
    }
  : {
      apiKey: customApiKey || defaultFirebaseConfig.apiKey,
      authDomain:
        import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || defaultFirebaseConfig.authDomain,
      projectId: customProjectId || defaultFirebaseConfig.projectId,
      storageBucket:
        import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ||
        defaultFirebaseConfig.storageBucket,
      messagingSenderId:
        import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ||
        defaultFirebaseConfig.messagingSenderId,
      appId: customAppId || defaultFirebaseConfig.appId,
    };

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });
