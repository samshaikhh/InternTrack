import { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { ensureDatabaseInitialized } from '../db/init.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getOrCreateUser, getStudentProfileForUser } from '../server/dbHelpers.ts';

export interface DbUser {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  role: string;
}

export interface DbStudentProfile {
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

export interface AuthRequest extends Request {
  firebaseUid?: string;
  dbUser?: DbUser;
  studentProfile?: DbStudentProfile | null;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing authentication token' });
    return;
  }

  const token = authHeader.split('Bearer ')[1];
  let decoded: DecodedIdToken;

  try {
    decoded = await adminAuth.verifyIdToken(token);
  } catch (error: any) {
    console.error('Firebase token verification failed:', error?.code, error?.message);
    if (error?.code === 'auth/id-token-expired') {
      res.status(401).json({ error: 'Session expired. Please sign in again.' });
      return;
    }
    if (
      typeof error?.message === 'string' &&
      (error.message.includes('aud') || error.message.includes('project'))
    ) {
      res.status(401).json({
        error:
          'Firebase project mismatch between client and server. Verify FIREBASE_PROJECT_ID matches your Firebase app.',
      });
      return;
    }
    res.status(401).json({ error: 'Unauthorized: Invalid or expired session' });
    return;
  }

  if (!decoded.email) {
    res.status(401).json({ error: 'Unauthorized: Account email is required' });
    return;
  }

  if (!process.env.SQL_HOST || !process.env.SQL_DB_NAME || !process.env.SQL_USER) {
    res.status(503).json({
      error:
        'Database is not configured on the server. Set SQL_HOST, SQL_PORT, SQL_USER, SQL_PASSWORD, and SQL_DB_NAME.',
    });
    return;
  }

  try {
    await ensureDatabaseInitialized();
    const dbUser = await getOrCreateUser(
      decoded.uid,
      decoded.email,
      decoded.name,
      decoded.picture
    );
    const studentProfile =
      dbUser.role === 'student' ? await getStudentProfileForUser(dbUser.id) : null;

    req.firebaseUid = decoded.uid;
    req.dbUser = dbUser;
    req.studentProfile = studentProfile;
    next();
  } catch (error: any) {
    console.error('Database user synchronization failed:', error);
    res.status(503).json({
      error:
        'Database connection unavailable. Please verify your PostgreSQL configuration and network access.',
    });
  }
};

export const requireMentor = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.dbUser || req.dbUser.role !== 'mentor') {
    res.status(403).json({ error: 'Forbidden: Mentor access is required' });
    return;
  }
  next();
};
