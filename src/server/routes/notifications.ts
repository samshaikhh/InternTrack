import crypto from 'node:crypto';
import { Router, Response } from 'express';
import { db } from '../../db/index.ts';
import {
  assignments,
  assignmentSubmissions,
  assignmentTargets,
  mentorInvitations,
  notifications,
  portalSettings,
  studentProfiles,
  users,
} from '../../db/schema.ts';
import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import { AuthRequest, requireAuth, requireMentor } from '../../middleware/auth.ts';
import {
  createNotification,
  getPortalSettings,
  hashInviteCode,
} from '../dbHelpers.ts';

const router = Router();

router.get('/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const settings = await getPortalSettings();
    res.json({
      user: req.dbUser,
      studentProfile: req.studentProfile,
      portalSettings: settings,
    });
  } catch (error: any) {
    console.error('Failed to get current user:', error);
    res.status(500).json({ error: 'Failed to load user session.' });
  }
});

router.patch('/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const { fullName, contactNumber } = req.body || {};
    if (typeof fullName === 'string' && fullName.trim()) {
      await db
        .update(users)
        .set({ fullName: fullName.trim(), updatedAt: new Date() })
        .where(eq(users.id, req.dbUser!.id));
    }

    if (req.studentProfile && contactNumber !== undefined) {
      await db
        .update(studentProfiles)
        .set({
          contactNumber:
            typeof contactNumber === 'string' && contactNumber.trim()
              ? contactNumber.trim()
              : null,
          updatedAt: new Date(),
        })
        .where(eq(studentProfiles.id, req.studentProfile.id));
    }

    const updatedUser = await db
      .select()
      .from(users)
      .where(eq(users.id, req.dbUser!.id))
      .limit(1);
    const updatedProfile = req.studentProfile
      ? await db
          .select()
          .from(studentProfiles)
          .where(eq(studentProfiles.id, req.studentProfile.id))
          .limit(1)
      : [];

    res.json({
      user: updatedUser[0],
      studentProfile: updatedProfile[0] || null,
    });
  } catch (error: any) {
    console.error('Failed to update profile:', error);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

router.get('/notifications', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    // Lazily generate deadline_approaching notifications for students within 24h
    if (req.dbUser!.role === 'student' && req.studentProfile) {
      const now = new Date();
      const soon = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      const allAssignments = await db.select().from(assignments);
      const myTargets = await db
        .select()
        .from(assignmentTargets)
        .where(eq(assignmentTargets.studentId, req.studentProfile.id));
      const targetSet = new Set(myTargets.map((t) => t.assignmentId));

      const mySubs = await db
        .select()
        .from(assignmentSubmissions)
        .where(eq(assignmentSubmissions.studentId, req.studentProfile.id));
      const submittedSet = new Set(mySubs.map((s) => s.assignmentId));

      const existingDeadlineNotifs = await db
        .select()
        .from(notifications)
        .where(
          and(
            eq(notifications.userId, req.dbUser!.id),
            eq(notifications.type, 'deadline_approaching')
          )
        );
      const notifiedAssignmentIds = new Set(
        existingDeadlineNotifs.map((n) => n.relatedEntityId)
      );

      for (const a of allAssignments) {
        const isAssigned = a.assignToAll || targetSet.has(a.id);
        if (!isAssigned) continue;
        if (submittedSet.has(a.id)) continue;
        if (notifiedAssignmentIds.has(a.id)) continue;
        if (a.deadline > now && a.deadline <= soon) {
          await createNotification({
            userId: req.dbUser!.id,
            type: 'deadline_approaching',
            title: 'Assignment Deadline Approaching',
            message: `"${a.title}" is due within 24 hours (${a.deadline.toLocaleString()}).`,
            relatedEntityType: 'assignment',
            relatedEntityId: a.id,
          });
        }
      }
    }

    const list = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, req.dbUser!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(30);

    const unreadCount = list.filter((n) => !n.isRead).length;
    res.json({ notifications: list, unreadCount });
  } catch (error: any) {
    console.error('Failed to load notifications:', error);
    res.status(500).json({ error: 'Failed to load notifications.' });
  }
});

router.patch('/notifications/:id/read', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid notification ID.' });
      return;
    }

    await db
      .update(notifications)
      .set({ isRead: true })
      .where(
        and(eq(notifications.id, id), eq(notifications.userId, req.dbUser!.id))
      );

    res.json({ ok: true });
  } catch (error: any) {
    console.error('Failed to mark notification read:', error);
    res.status(500).json({ error: 'Failed to update notification.' });
  }
});

router.post('/notifications/read-all', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.userId, req.dbUser!.id));
    res.json({ ok: true });
  } catch (error: any) {
    console.error('Failed to mark all notifications read:', error);
    res.status(500).json({ error: 'Failed to update notifications.' });
  }
});

router.get('/settings', requireAuth, async (_req: AuthRequest, res: Response) => {
  try {
    const settings = await getPortalSettings();
    res.json({ settings });
  } catch (error: any) {
    console.error('Failed to fetch settings:', error);
    res.status(500).json({ error: 'Failed to load settings.' });
  }
});

router.patch('/settings', requireAuth, requireMentor, async (req: AuthRequest, res: Response) => {
  try {
    const settings = await getPortalSettings();
    const { frequentAbsenceThreshold, sessionDefaultTitle } = req.body || {};

    const updates: Record<string, any> = {
      updatedByUserId: req.dbUser!.id,
      updatedAt: new Date(),
    };

    if (
      frequentAbsenceThreshold !== undefined &&
      Number.isInteger(Number(frequentAbsenceThreshold)) &&
      Number(frequentAbsenceThreshold) >= 1 &&
      Number(frequentAbsenceThreshold) <= 30
    ) {
      updates.frequentAbsenceThreshold = Number(frequentAbsenceThreshold);
    }

    if (typeof sessionDefaultTitle === 'string' && sessionDefaultTitle.trim()) {
      updates.sessionDefaultTitle = sessionDefaultTitle.trim();
    }

    const updated = await db
      .update(portalSettings)
      .set(updates)
      .where(eq(portalSettings.id, settings.id))
      .returning();

    res.json({ settings: updated[0] });
  } catch (error: any) {
    console.error('Failed to update settings:', error);
    res.status(500).json({ error: 'Failed to update settings.' });
  }
});

// Mentor invitations (controlled mentor provisioning)
router.get('/mentor-invites', requireAuth, requireMentor, async (_req: AuthRequest, res: Response) => {
  try {
    const invites = await db
      .select({
        id: mentorInvitations.id,
        email: mentorInvitations.email,
        usedAt: mentorInvitations.usedAt,
        expiresAt: mentorInvitations.expiresAt,
        createdAt: mentorInvitations.createdAt,
      })
      .from(mentorInvitations)
      .orderBy(desc(mentorInvitations.createdAt));

    res.json({ invites });
  } catch (error: any) {
    console.error('Failed to list mentor invites:', error);
    res.status(500).json({ error: 'Failed to load mentor invitations.' });
  }
});

router.post('/mentor-invites', requireAuth, requireMentor, async (req: AuthRequest, res: Response) => {
  try {
    const { email, expiresInDays } = req.body || {};
    const normalizedEmail =
      typeof email === 'string' && email.includes('@')
        ? email.trim().toLowerCase()
        : null;

    const days = Math.min(30, Math.max(1, Number(expiresInDays) || 7));
    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    const rawCode = `IT-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    const codeHash = hashInviteCode(rawCode);

    const inserted = await db
      .insert(mentorInvitations)
      .values({
        email: normalizedEmail,
        codeHash,
        invitedByUserId: req.dbUser!.id,
        expiresAt,
      })
      .returning({
        id: mentorInvitations.id,
        email: mentorInvitations.email,
        expiresAt: mentorInvitations.expiresAt,
        createdAt: mentorInvitations.createdAt,
      });

    res.status(201).json({
      invite: inserted[0],
      inviteCode: rawCode,
    });
  } catch (error: any) {
    console.error('Failed to create mentor invite:', error);
    res.status(500).json({ error: 'Failed to create mentor invitation.' });
  }
});

router.delete('/mentor-invites/:id', requireAuth, requireMentor, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid invitation ID.' });
      return;
    }
    await db
      .delete(mentorInvitations)
      .where(and(eq(mentorInvitations.id, id), isNull(mentorInvitations.usedAt)));
    res.json({ deleted: true });
  } catch (error: any) {
    console.error('Failed to revoke mentor invite:', error);
    res.status(500).json({ error: 'Failed to revoke invitation.' });
  }
});

router.post('/mentor-invites/redeem', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    if (req.dbUser!.role === 'mentor') {
      res.json({ user: req.dbUser, message: 'You already have mentor access.' });
      return;
    }

    const { code } = req.body || {};
    if (!code || typeof code !== 'string' || !code.trim()) {
      res.status(400).json({ error: 'Invitation code is required.' });
      return;
    }

    const codeHash = hashInviteCode(code);
    const now = new Date();

    const matching = await db
      .select()
      .from(mentorInvitations)
      .where(
        and(
          eq(mentorInvitations.codeHash, codeHash),
          isNull(mentorInvitations.usedAt),
          gt(mentorInvitations.expiresAt, now)
        )
      )
      .limit(1);

    if (matching.length === 0) {
      res.status(400).json({ error: 'Invalid or expired mentor invitation code.' });
      return;
    }

    const invite = matching[0];
    if (invite.email && invite.email !== req.dbUser!.email.toLowerCase()) {
      res.status(403).json({
        error: 'This invitation code is restricted to a different email address.',
      });
      return;
    }

    await db.transaction(async (tx) => {
      await tx
        .update(mentorInvitations)
        .set({ usedByUserId: req.dbUser!.id, usedAt: now })
        .where(eq(mentorInvitations.id, invite.id));

      await tx
        .update(users)
        .set({ role: 'mentor', updatedAt: now })
        .where(eq(users.id, req.dbUser!.id));

      await tx
        .update(studentProfiles)
        .set({ isActive: false, updatedAt: now })
        .where(eq(studentProfiles.userId, req.dbUser!.id));
    });

    const updated = await db
      .select()
      .from(users)
      .where(eq(users.id, req.dbUser!.id))
      .limit(1);

    res.json({ user: updated[0] });
  } catch (error: any) {
    console.error('Failed to redeem mentor invite:', error);
    res.status(500).json({ error: 'Failed to redeem invitation code.' });
  }
});

export default router;
