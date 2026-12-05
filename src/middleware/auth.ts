import { Request, Response, NextFunction } from 'express';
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
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email) {
      res.status(401).json({ error: 'Unauthorized: Account email is required' });
      return;
    }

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
  } catch (error) {
    console.error('Authentication verification failed:', error);
    res.status(401).json({ error: 'Unauthorized: Invalid or expired session' });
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
