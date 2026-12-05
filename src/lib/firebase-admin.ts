import { initializeApp, getApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const projectId =
  process.env.FIREBASE_PROJECT_ID ||
  process.env.VITE_FIREBASE_PROJECT_ID ||
  firebaseConfig.projectId;

// Verifying Firebase ID tokens only requires projectId (no service account key needed).
const adminApp = getApps().length ? getApp() : initializeApp({ projectId });

export const adminAuth = getAuth(adminApp);
