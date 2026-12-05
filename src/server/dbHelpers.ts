import crypto from 'node:crypto';
import { db } from '../db/index.ts';
import {
  users,
  studentProfiles,
  portalSettings,
  mentorInvitations,
  notifications,
} from '../db/schema.ts';
import { and, eq, gt, isNull } from 'drizzle-orm';

const DEFAULT_ADMIN_EMAIL = 'iamsamsershaikh@gmail.com';

export function hashInviteCode(code: string): string {
  return crypto.createHash('sha256').update(code.trim()).digest('hex');
}

export function isInitialAdminEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  const configured = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (configured && normalized === configured) {
    return true;
  }
  return normalized === DEFAULT_ADMIN_EMAIL;
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  fullName?: string,
  avatarUrl?: string
) {
  try {
    const normalizedEmail = email.trim().toLowerCase();
    const displayName =
      fullName && fullName.trim().length > 0
        ? fullName.trim()
        : normalizedEmail.split('@')[0];

    const existingByUid = await db
      .select()
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);

    let role: 'mentor' | 'student' = 'student';
    if (existingByUid.length > 0) {
      role = existingByUid[0].role === 'mentor' ? 'mentor' : 'student';
    } else if (isInitialAdminEmail(normalizedEmail)) {
      role = 'mentor';
    } else {
      // Check if this email has an active email-bound mentor invitation
      const now = new Date();
      const matchingInvite = await db
        .select()
        .from(mentorInvitations)
        .where(
          and(
            eq(mentorInvitations.email, normalizedEmail),
            isNull(mentorInvitations.usedAt),
            gt(mentorInvitations.expiresAt, now)
          )
        )
        .limit(1);

      if (matchingInvite.length > 0) {
        role = 'mentor';
      }
    }

    // Ensure initial admin email is always mentor
    if (isInitialAdminEmail(normalizedEmail)) {
      role = 'mentor';
    }

    const preservedName =
      existingByUid.length > 0 && existingByUid[0].fullName.trim().length > 0
        ? existingByUid[0].fullName
        : displayName;

    const upserted = await db
      .insert(users)
      .values({
        uid,
        email: normalizedEmail,
        fullName: displayName,
        avatarUrl: avatarUrl || null,
        role,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: normalizedEmail,
          fullName: preservedName,
          avatarUrl: avatarUrl || null,
          role,
          updatedAt: new Date(),
        },
      })
      .returning();

    const userRecord = upserted[0];

    // Mark email-bound mentor invitation as used if applicable
    if (role === 'mentor' && !isInitialAdminEmail(normalizedEmail)) {
      await db
        .update(mentorInvitations)
        .set({
          usedByUserId: userRecord.id,
          usedAt: new Date(),
        })
        .where(
          and(
            eq(mentorInvitations.email, normalizedEmail),
            isNull(mentorInvitations.usedAt)
          )
        );
    }

    // Automatically link or create a student_profiles row for every student user
    if (userRecord.role === 'student') {
      await ensureStudentProfileForUser(userRecord);
    }

    return userRecord;
  } catch (error) {
    console.error('Database query failed in getOrCreateUser:', error);
    throw new Error('Failed to synchronize user profile.', { cause: error });
  }
}

export async function ensureStudentProfileForUser(userRecord: {
  id: number;
  email: string;
  fullName: string;
  role: string;
  createdAt?: Date | string | null;
}) {
  if (userRecord.role !== 'student') {
    return null;
  }

  try {
    // 1. Primary lookup by authenticated user_id
    const existingByUserId = await db
      .select()
      .from(studentProfiles)
      .where(eq(studentProfiles.userId, userRecord.id))
      .limit(1);

    if (existingByUserId.length > 0) {
      return existingByUserId[0];
    }

    const normalizedEmail = userRecord.email.trim().toLowerCase();

    // 2. Link any mentor pre-registered profile matching this email if still unlinked
    const linked = await db
      .update(studentProfiles)
      .set({ userId: userRecord.id, updatedAt: new Date() })
      .where(
        and(
          eq(studentProfiles.email, normalizedEmail),
          isNull(studentProfiles.userId)
        )
      )
      .returning();

    if (linked.length > 0) {
      return linked[0];
    }

    // 3. Auto-create a new student profile for newly registered Google student
    const regDate = userRecord.createdAt
      ? new Date(userRecord.createdAt)
      : new Date();
    const year = regDate.getUTCFullYear();
    const startDate = regDate.toISOString().slice(0, 10);

    let candidateCode = `INT-${year}-${String(userRecord.id).padStart(4, '0')}`;
    const codeCollision = await db
      .select({ id: studentProfiles.id })
      .from(studentProfiles)
      .where(eq(studentProfiles.studentCode, candidateCode))
      .limit(1);

    if (codeCollision.length > 0) {
      candidateCode = `INT-${year}-${userRecord.id}-${crypto
        .randomBytes(2)
        .toString('hex')
        .toUpperCase()}`;
    }

    await db
      .insert(studentProfiles)
      .values({
        userId: userRecord.id,
        fullName: userRecord.fullName.trim() || normalizedEmail.split('@')[0],
        email: normalizedEmail,
        studentCode: candidateCode,
        batch: null,
        startDate,
        contactNumber: null,
        isActive: true,
        createdByUserId: null,
      })
      .onConflictDoNothing();

    const finalByUserId = await db
      .select()
      .from(studentProfiles)
      .where(eq(studentProfiles.userId, userRecord.id))
      .limit(1);

    return finalByUserId[0] || null;
  } catch (error) {
    console.error('Database query failed in ensureStudentProfileForUser:', error);
    throw new Error('Failed to provision student profile.', { cause: error });
  }
}

export async function backfillMissingStudentProfiles() {
  try {
    const missingUsers = await db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        createdAt: users.createdAt,
      })
      .from(users)
      .leftJoin(studentProfiles, eq(users.id, studentProfiles.userId))
      .where(and(eq(users.role, 'student'), isNull(studentProfiles.id)));

    for (const u of missingUsers) {
      await ensureStudentProfileForUser(u);
    }
    return missingUsers.length;
  } catch (error) {
    console.error('Database query failed in backfillMissingStudentProfiles:', error);
    return 0;
  }
}

export async function getStudentProfileForUser(userId: number) {
  try {
    const rows = await db
      .select()
      .from(studentProfiles)
      .where(eq(studentProfiles.userId, userId))
      .limit(1);
    return rows[0] || null;
  } catch (error) {
    console.error('Database query failed in getStudentProfileForUser:', error);
    throw new Error('Failed to fetch student profile.', { cause: error });
  }
}

export async function getPortalSettings() {
  try {
    const existing = await db.select().from(portalSettings).limit(1);
    if (existing.length > 0) {
      return existing[0];
    }
    const inserted = await db
      .insert(portalSettings)
      .values({
        frequentAbsenceThreshold: 3,
        sessionDefaultTitle: 'Daily Training Session',
      })
      .returning();
    return inserted[0];
  } catch (error) {
    console.error('Database query failed in getPortalSettings:', error);
    throw new Error('Failed to fetch portal settings.', { cause: error });
  }
}

export function calculateAttendanceMetrics(
  records: Array<{ status: string; isExcluded?: boolean }>
) {
  let presentCount = 0;
  let absentCount = 0;

  for (const r of records) {
    if (r.isExcluded) {
      continue;
    }
    if (r.status === 'present') {
      presentCount += 1;
    } else if (r.status === 'absent') {
      absentCount += 1;
    }
  }

  const eligibleSessions = presentCount + absentCount;
  const attendancePercentage =
    eligibleSessions > 0
      ? Math.round((presentCount / eligibleSessions) * 1000) / 10
      : 0;

  return {
    totalSessions: records.length,
    eligibleSessions,
    presentCount,
    absentCount,
    attendancePercentage,
  };
}

export async function createNotification(input: {
  userId: number;
  type: string;
  title: string;
  message: string;
  relatedEntityType?: string;
  relatedEntityId?: number;
}) {
  try {
    await db.insert(notifications).values({
      userId: input.userId,
      type: input.type,
      title: input.title,
      message: input.message,
      relatedEntityType: input.relatedEntityType || null,
      relatedEntityId: input.relatedEntityId || null,
    });
  } catch (error) {
    console.error('Failed to create notification:', error);
  }
}
