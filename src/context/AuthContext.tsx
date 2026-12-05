import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import {
  User as FirebaseUser,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import { apiRequest } from '../lib/api.ts';

export interface PortalUser {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  role: 'mentor' | 'student';
}

export interface StudentProfile {
  id: number;
  userId: number | null;
  fullName: string;
  email: string;
  studentCode: string;
  batch: string | null;
  startDate: string;
  contactNumber: string | null;
  isActive: boolean;
}

export interface PortalSettings {
  id: number;
  frequentAbsenceThreshold: number;
  sessionDefaultTitle: string;
}

export interface NotificationItem {
  id: number;
  type: string;
  title: string;
  message: string;
  relatedEntityType: string | null;
  relatedEntityId: number | null;
  isRead: boolean;
  createdAt: string;
}

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  user: PortalUser | null;
  studentProfile: StudentProfile | null;
  portalSettings: PortalSettings | null;
  notifications: NotificationItem[];
  unreadCount: number;
  loading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  markNotificationRead: (id: number) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [user, setUser] = useState<PortalUser | null>(null);
  const [studentProfile, setStudentProfile] = useState<StudentProfile | null>(null);
  const [portalSettings, setPortalSettings] = useState<PortalSettings | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const refreshNotifications = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      const data = await apiRequest<{
        notifications: NotificationItem[];
        unreadCount: number;
      }>('/api/notifications');
      setNotifications(data.notifications || []);
      setUnreadCount(data.unreadCount || 0);
    } catch {
      // ignore background notification errors
    }
  }, []);

  const syncWithBackend = useCallback(async () => {
    if (!auth.currentUser) {
      setUser(null);
      setStudentProfile(null);
      setPortalSettings(null);
      setNotifications([]);
      setUnreadCount(0);
      return;
    }

    try {
      setAuthError(null);
      const data = await apiRequest<{
        user: PortalUser;
        studentProfile: StudentProfile | null;
        portalSettings: PortalSettings;
      }>('/api/me');
      setUser(data.user);
      setStudentProfile(data.studentProfile);
      setPortalSettings(data.portalSettings);
      await refreshNotifications();
    } catch (err: any) {
      console.error('Failed to sync account:', err);
      setAuthError(err?.message || 'Failed to load your account profile.');
    }
  }, [refreshNotifications]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (fbUser) {
        await syncWithBackend();
      } else {
        setUser(null);
        setStudentProfile(null);
        setPortalSettings(null);
        setNotifications([]);
        setUnreadCount(0);
      }
      setLoading(false);
    });
    return () => unsub();
  }, [syncWithBackend]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      const prevUid = auth.currentUser?.uid ?? null;
      const result = await signInWithPopup(auth, googleAuthProvider);
      if (prevUid && result.user?.uid === prevUid) {
        await syncWithBackend();
      }
    } catch (err: any) {
      if (err?.code === 'auth/popup-closed-by-user') {
        return;
      }
      if (err?.code === 'auth/unauthorized-domain') {
        const host =
          typeof window !== 'undefined' ? window.location.hostname : 'this domain';
        setAuthError(
          `Domain "${host}" is not authorized for Google Sign-In. Add "${host}" in Firebase Console → Authentication → Settings → Authorized domains.`
        );
        return;
      }
      if (err?.code === 'auth/popup-blocked') {
        setAuthError(
          'Sign-in popup was blocked by your browser. Please allow popups for this site and try again.'
        );
        return;
      }
      setAuthError(err?.message || 'Google sign-in failed. Please try again.');
    }
  }, [syncWithBackend]);

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
    setUser(null);
    setStudentProfile(null);
    setNotifications([]);
    setUnreadCount(0);
  }, []);

  const markNotificationRead = useCallback(async (id: number) => {
    await apiRequest(`/api/notifications/${id}/read`, { method: 'PATCH' });
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
    setUnreadCount((prev) => Math.max(0, prev - 1));
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        user,
        studentProfile,
        portalSettings,
        notifications,
        unreadCount,
        loading,
        authError,
        signInWithGoogle,
        signOut,
        refreshSession: syncWithBackend,
        refreshNotifications,
        markNotificationRead,
        markAllNotificationsRead,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
