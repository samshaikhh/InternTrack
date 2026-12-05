import fs from 'node:fs';
import { Router, Response } from 'express';
import { db } from '../../db/index.ts';
import {
  assignments,
  assignmentTargets,
  assignmentSubmissions,
  studentProfiles,
  users,
} from '../../db/schema.ts';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { AuthRequest, requireAuth, requireMentor } from '../../middleware/auth.ts';
import { createNotification } from '../dbHelpers.ts';
import {
  referenceUpload,
  submissionUpload,
  resolveSafeUploadPath,
} from '../upload.ts';

const router = Router();

function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

router.get('/', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const allAssignments = await db
      .select({
        id: assignments.id,
        title: assignments.title,
        description: assignments.description,
        deadline: assignments.deadline,
        assignToAll: assignments.assignToAll,
        allowResubmission: assignments.allowResubmission,
        referenceFileName: assignments.referenceFileName,
        referenceFileSize: assignments.referenceFileSize,
        createdAt: assignments.createdAt,
        createdByName: users.fullName,
      })
      .from(assignments)
      .innerJoin(users, eq(assignments.createdByUserId, users.id))
      .orderBy(desc(assignments.deadline));

    const targets = await db.select().from(assignmentTargets);
    const targetsByAssignment = new Map<number, number[]>();
    for (const t of targets) {
      const list = targetsByAssignment.get(t.assignmentId) || [];
      list.push(t.studentId);
      targetsByAssignment.set(t.assignmentId, list);
    }

    if (req.dbUser!.role === 'mentor') {
      const activeStudents = await db
        .select()
        .from(studentProfiles)
        .where(eq(studentProfiles.isActive, true));
      const allSubmissions = await db.select().from(assignmentSubmissions);

      const subsByAssignment = new Map<number, typeof allSubmissions>();
      for (const s of allSubmissions) {
        const list = subsByAssignment.get(s.assignmentId) || [];
        list.push(s);
        subsByAssignment.set(s.assignmentId, list);
      }

      const enriched = allAssignments.map((a) => {
        const targetIds = targetsByAssignment.get(a.id) || [];
        const totalAssigned = a.assignToAll ? activeStudents.length : targetIds.length;
        const subs = subsByAssignment.get(a.id) || [];
        const submittedCount = subs.length;
        const reviewedCount = subs.filter((s) => s.status === 'reviewed').length;
        const lateCount = subs.filter((s) => s.status === 'late').length;
        return {
          ...a,
          targetStudentIds: targetIds,
          stats: {
            totalAssigned,
            submittedCount,
            reviewedCount,
            lateCount,
            pendingCount: Math.max(0, totalAssigned - submittedCount),
          },
        };
      });

      res.json({ assignments: enriched });
      return;
    }

    // Student role
    if (!req.studentProfile) {
      res.json({ assignments: [] });
      return;
    }

    const sid = req.studentProfile.id;
    const mySubmissions = await db
      .select()
      .from(assignmentSubmissions)
      .where(eq(assignmentSubmissions.studentId, sid));
    const subByAssignment = new Map(mySubmissions.map((s) => [s.assignmentId, s]));

    const studentAssignments = allAssignments
      .filter((a) => {
        if (a.assignToAll) return true;
        const targetIds = targetsByAssignment.get(a.id) || [];
        return targetIds.includes(sid);
      })
      .map((a) => {
        const mySub = subByAssignment.get(a.id) || null;
        return {
          ...a,
          mySubmission: mySub,
          effectiveStatus: mySub ? mySub.status : 'pending',
        };
      });

    res.json({ assignments: studentAssignments });
  } catch (error: any) {
    console.error('Failed to list assignments:', error);
    res.status(500).json({ error: 'Failed to load assignments.' });
  }
});

router.post(
  '/',
  requireAuth,
  requireMentor,
  referenceUpload.single('referenceFile'),
  async (req: AuthRequest, res: Response) => {
    try {
      const { title, description, deadline, assignToAll, allowResubmission, targetStudentIds } =
        req.body || {};

      if (!title || typeof title !== 'string' || !title.trim()) {
        res.status(400).json({ error: 'Assignment title is required.' });
        return;
      }
      if (!description || typeof description !== 'string' || !description.trim()) {
        res.status(400).json({ error: 'Assignment description is required.' });
        return;
      }
      const parsedDeadline = new Date(deadline);
      if (!deadline || Number.isNaN(parsedDeadline.getTime())) {
        res.status(400).json({ error: 'Valid submission deadline is required.' });
        return;
      }

      const isAssignAll = assignToAll === true || assignToAll === 'true';
      const isAllowResubmit =
        allowResubmission === undefined ||
        allowResubmission === true ||
        allowResubmission === 'true';

      let parsedTargets: number[] = [];
      if (!isAssignAll) {
        if (Array.isArray(targetStudentIds)) {
          parsedTargets = targetStudentIds.map(Number).filter((n) => Number.isInteger(n) && n > 0);
        } else if (typeof targetStudentIds === 'string' && targetStudentIds.trim()) {
          try {
            const arr = JSON.parse(targetStudentIds);
            if (Array.isArray(arr)) {
              parsedTargets = arr.map(Number).filter((n) => Number.isInteger(n) && n > 0);
            }
          } catch {
            parsedTargets = targetStudentIds
              .split(',')
              .map((x) => Number(x.trim()))
              .filter((n) => Number.isInteger(n) && n > 0);
          }
        }
        if (parsedTargets.length === 0) {
          res.status(400).json({ error: 'Select at least one student or assign to all.' });
          return;
        }
      }

      const file = req.file;
      const inserted = await db
        .insert(assignments)
        .values({
          title: title.trim(),
          description: description.trim(),
          deadline: parsedDeadline,
          assignToAll: isAssignAll,
          allowResubmission: isAllowResubmit,
          referenceFileName: file?.originalname ?? null,
          referenceFilePath: file?.filename ?? null,
          referenceFileMime: file?.mimetype ?? null,
          referenceFileSize: file?.size ?? null,
          createdByUserId: req.dbUser!.id,
        })
        .returning();

      const assignment = inserted[0];

      if (!isAssignAll && parsedTargets.length > 0) {
        await db.insert(assignmentTargets).values(
          parsedTargets.map((sid) => ({
            assignmentId: assignment.id,
            studentId: sid,
          }))
        );
      }

      // Notify targeted students
      const studentsToNotify = isAssignAll
        ? await db
            .select()
            .from(studentProfiles)
            .where(eq(studentProfiles.isActive, true))
        : await db
            .select()
            .from(studentProfiles)
            .where(inArray(studentProfiles.id, parsedTargets));

      for (const s of studentsToNotify) {
        if (s.userId) {
          await createNotification({
            userId: s.userId,
            type: 'assignment_created',
            title: 'New Assignment Posted',
            message: `"${assignment.title}" is due on ${parsedDeadline.toLocaleDateString()}.`,
            relatedEntityType: 'assignment',
            relatedEntityId: assignment.id,
          });
        }
      }

      res.status(201).json({ assignment });
    } catch (error: any) {
      console.error('Failed to create assignment:', error);
      res.status(500).json({ error: 'Failed to create assignment.' });
    }
  }
);

router.get('/submissions/all', requireAuth, requireMentor, async (req: AuthRequest, res: Response) => {
  try {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'all';
    const assignmentIdFilter = req.query.assignmentId ? Number(req.query.assignmentId) : null;
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    const rows = await db
      .select({
        id: assignmentSubmissions.id,
        assignmentId: assignmentSubmissions.assignmentId,
        assignmentTitle: assignments.title,
        deadline: assignments.deadline,
        studentId: studentProfiles.id,
        studentName: studentProfiles.fullName,
        studentEmail: studentProfiles.email,
        studentCode: studentProfiles.studentCode,
        status: assignmentSubmissions.status,
        submissionType: assignmentSubmissions.submissionType,
        fileName: assignmentSubmissions.fileName,
        fileSize: assignmentSubmissions.fileSize,
        linkUrl: assignmentSubmissions.linkUrl,
        studentNotes: assignmentSubmissions.studentNotes,
        mentorFeedback: assignmentSubmissions.mentorFeedback,
        reviewedAt: assignmentSubmissions.reviewedAt,
        submittedAt: assignmentSubmissions.submittedAt,
      })
      .from(assignmentSubmissions)
      .innerJoin(assignments, eq(assignmentSubmissions.assignmentId, assignments.id))
      .innerJoin(studentProfiles, eq(assignmentSubmissions.studentId, studentProfiles.id))
      .orderBy(desc(assignmentSubmissions.submittedAt));

    const filtered = rows.filter((row) => {
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (assignmentIdFilter && row.assignmentId !== assignmentIdFilter) return false;
      if (q) {
        const hay = `${row.studentName} ${row.studentCode} ${row.assignmentTitle} ${row.fileName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    res.json({ submissions: filtered });
  } catch (error: any) {
    console.error('Failed to fetch submissions:', error);
    res.status(500).json({ error: 'Failed to load assignment submissions.' });
  }
});

router.patch(
  '/submissions/:submissionId/review',
  requireAuth,
  requireMentor,
  async (req: AuthRequest, res: Response) => {
    try {
      const submissionId = Number(req.params.submissionId);
      if (!Number.isInteger(submissionId) || submissionId <= 0) {
        res.status(400).json({ error: 'Invalid submission ID.' });
        return;
      }

      const { mentorFeedback } = req.body || {};
      const feedbackText =
        typeof mentorFeedback === 'string' ? mentorFeedback.trim() : '';

      const existing = await db
        .select()
        .from(assignmentSubmissions)
        .where(eq(assignmentSubmissions.id, submissionId))
        .limit(1);

      if (existing.length === 0) {
        res.status(404).json({ error: 'Submission not found.' });
        return;
      }

      const updated = await db
        .update(assignmentSubmissions)
        .set({
          mentorFeedback: feedbackText || null,
          status: 'reviewed',
          reviewedByUserId: req.dbUser!.id,
          reviewedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(assignmentSubmissions.id, submissionId))
        .returning();

      const studentRows = await db
        .select()
        .from(studentProfiles)
        .where(eq(studentProfiles.id, existing[0].studentId))
        .limit(1);

      const assignmentRows = await db
        .select()
        .from(assignments)
        .where(eq(assignments.id, existing[0].assignmentId))
        .limit(1);

      if (studentRows[0]?.userId && assignmentRows[0]) {
        await createNotification({
          userId: studentRows[0].userId,
          type: 'feedback_received',
          title: 'Mentor Feedback Received',
          message: `Your submission for "${assignmentRows[0].title}" has been reviewed.`,
          relatedEntityType: 'assignment',
          relatedEntityId: assignmentRows[0].id,
        });
      }

      res.json({ submission: updated[0] });
    } catch (error: any) {
      console.error('Failed to review submission:', error);
      res.status(500).json({ error: 'Failed to save feedback.' });
    }
  }
);

router.get('/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid assignment ID.' });
      return;
    }

    const rows = await db
      .select({
        id: assignments.id,
        title: assignments.title,
        description: assignments.description,
        deadline: assignments.deadline,
        assignToAll: assignments.assignToAll,
        allowResubmission: assignments.allowResubmission,
        referenceFileName: assignments.referenceFileName,
        referenceFileSize: assignments.referenceFileSize,
        createdAt: assignments.createdAt,
        createdByName: users.fullName,
      })
      .from(assignments)
      .innerJoin(users, eq(assignments.createdByUserId, users.id))
      .where(eq(assignments.id, id))
      .limit(1);

    if (rows.length === 0) {
      res.status(404).json({ error: 'Assignment not found.' });
      return;
    }

    const assignment = rows[0];
    const targetRows = await db
      .select()
      .from(assignmentTargets)
      .where(eq(assignmentTargets.assignmentId, id));
    const targetIds = targetRows.map((t) => t.studentId);

    if (req.dbUser!.role === 'mentor') {
      const assignedStudents = assignment.assignToAll
        ? await db
            .select()
            .from(studentProfiles)
            .where(eq(studentProfiles.isActive, true))
            .orderBy(studentProfiles.fullName)
        : targetIds.length > 0
        ? await db
            .select()
            .from(studentProfiles)
            .where(inArray(studentProfiles.id, targetIds))
            .orderBy(studentProfiles.fullName)
        : [];

      const subs = await db
        .select()
        .from(assignmentSubmissions)
        .where(eq(assignmentSubmissions.assignmentId, id));
      const subByStudent = new Map(subs.map((s) => [s.studentId, s]));

      const studentRoster = assignedStudents.map((s) => {
        const sub = subByStudent.get(s.id) || null;
        return {
          studentId: s.id,
          fullName: s.fullName,
          email: s.email,
          studentCode: s.studentCode,
          batch: s.batch,
          status: sub ? sub.status : 'pending',
          submission: sub,
        };
      });

      res.json({
        assignment,
        targetStudentIds: targetIds,
        studentRoster,
      });
      return;
    }

    // Student access check
    if (!req.studentProfile) {
      res.status(403).json({ error: 'Student profile is required.' });
      return;
    }
    if (!assignment.assignToAll && !targetIds.includes(req.studentProfile.id)) {
      res.status(403).json({ error: 'You are not assigned to this assignment.' });
      return;
    }

    const mySubRows = await db
      .select()
      .from(assignmentSubmissions)
      .where(
        and(
          eq(assignmentSubmissions.assignmentId, id),
          eq(assignmentSubmissions.studentId, req.studentProfile.id)
        )
      )
      .limit(1);

    res.json({
      assignment,
      mySubmission: mySubRows[0] || null,
      effectiveStatus: mySubRows[0] ? mySubRows[0].status : 'pending',
    });
  } catch (error: any) {
    console.error('Failed to get assignment details:', error);
    res.status(500).json({ error: 'Failed to load assignment details.' });
  }
});

router.patch('/:id', requireAuth, requireMentor, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid assignment ID.' });
      return;
    }

    const existing = await db
      .select()
      .from(assignments)
      .where(eq(assignments.id, id))
      .limit(1);
    if (existing.length === 0) {
      res.status(404).json({ error: 'Assignment not found.' });
      return;
    }

    const { title, description, deadline, allowResubmission } = req.body || {};
    const updates: Record<string, any> = { updatedAt: new Date() };
    if (typeof title === 'string' && title.trim()) updates.title = title.trim();
    if (typeof description === 'string' && description.trim())
      updates.description = description.trim();
    if (deadline) {
      const parsed = new Date(deadline);
      if (!Number.isNaN(parsed.getTime())) updates.deadline = parsed;
    }
    if (typeof allowResubmission === 'boolean') {
      updates.allowResubmission = allowResubmission;
    }

    const updated = await db
      .update(assignments)
      .set(updates)
      .where(eq(assignments.id, id))
      .returning();

    res.json({ assignment: updated[0] });
  } catch (error: any) {
    console.error('Failed to update assignment:', error);
    res.status(500).json({ error: 'Failed to update assignment.' });
  }
});

router.delete('/:id', requireAuth, requireMentor, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid assignment ID.' });
      return;
    }

    const existing = await db
      .select()
      .from(assignments)
      .where(eq(assignments.id, id))
      .limit(1);
    if (existing.length === 0) {
      res.status(404).json({ error: 'Assignment not found.' });
      return;
    }

    if (existing[0].referenceFilePath) {
      const safePath = resolveSafeUploadPath('references', existing[0].referenceFilePath);
      if (safePath && fs.existsSync(safePath)) {
        fs.unlinkSync(safePath);
      }
    }

    await db.delete(assignments).where(eq(assignments.id, id));
    res.json({ deleted: true });
  } catch (error: any) {
    console.error('Failed to delete assignment:', error);
    res.status(500).json({ error: 'Failed to delete assignment.' });
  }
});

router.post(
  '/:id/submit',
  requireAuth,
  submissionUpload.single('file'),
  async (req: AuthRequest, res: Response) => {
    try {
      if (req.dbUser!.role !== 'student' || !req.studentProfile) {
        res.status(403).json({
          error: 'Only registered internship students can submit assignments.',
        });
        return;
      }
      if (!req.studentProfile.isActive) {
        res.status(403).json({ error: 'Your student account is currently inactive.' });
        return;
      }

      const assignmentId = Number(req.params.id);
      if (!Number.isInteger(assignmentId) || assignmentId <= 0) {
        res.status(400).json({ error: 'Invalid assignment ID.' });
        return;
      }

      const assignmentRows = await db
        .select()
        .from(assignments)
        .where(eq(assignments.id, assignmentId))
        .limit(1);
      if (assignmentRows.length === 0) {
        res.status(404).json({ error: 'Assignment not found.' });
        return;
      }
      const assignment = assignmentRows[0];

      if (!assignment.assignToAll) {
        const target = await db
          .select()
          .from(assignmentTargets)
          .where(
            and(
              eq(assignmentTargets.assignmentId, assignmentId),
              eq(assignmentTargets.studentId, req.studentProfile.id)
            )
          )
          .limit(1);
        if (target.length === 0) {
          res.status(403).json({ error: 'You are not assigned to this assignment.' });
          return;
        }
      }

      const existingSub = await db
        .select()
        .from(assignmentSubmissions)
        .where(
          and(
            eq(assignmentSubmissions.assignmentId, assignmentId),
            eq(assignmentSubmissions.studentId, req.studentProfile.id)
          )
        )
        .limit(1);

      if (existingSub.length > 0 && !assignment.allowResubmission) {
        res.status(400).json({
          error: 'Resubmission is disabled for this assignment.',
        });
        return;
      }

      const { submissionType, linkUrl, studentNotes } = req.body || {};
      const file = req.file;

      const isLink = submissionType === 'link' || (!file && typeof linkUrl === 'string' && linkUrl.trim().length > 0);
      if (isLink) {
        if (!linkUrl || typeof linkUrl !== 'string' || !isValidHttpUrl(linkUrl.trim())) {
          res.status(400).json({
            error: 'Please provide a valid http:// or https:// submission URL.',
          });
          return;
        }
      } else if (!file) {
        res.status(400).json({
          error: 'Please upload a file (PDF, DOCX, PPTX, ZIP, JPG, PNG) or provide a valid link.',
        });
        return;
      }

      const now = new Date();
      const status = now > assignment.deadline ? 'late' : 'submitted';

      // Clean up old file if replacing
      if (existingSub[0]?.filePath && file) {
        const oldPath = resolveSafeUploadPath('submissions', existingSub[0].filePath);
        if (oldPath && fs.existsSync(oldPath)) {
          fs.unlinkSync(oldPath);
        }
      }

      const saved = await db
        .insert(assignmentSubmissions)
        .values({
          assignmentId,
          studentId: req.studentProfile.id,
          status,
          submissionType: isLink ? 'link' : 'file',
          fileName: isLink ? null : file!.originalname,
          filePath: isLink ? null : file!.filename,
          fileMime: isLink ? null : file!.mimetype,
          fileSize: isLink ? null : file!.size,
          linkUrl: isLink ? linkUrl.trim() : null,
          studentNotes:
            typeof studentNotes === 'string' && studentNotes.trim()
              ? studentNotes.trim()
              : null,
          submittedAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [assignmentSubmissions.assignmentId, assignmentSubmissions.studentId],
          set: {
            status,
            submissionType: isLink ? 'link' : 'file',
            fileName: isLink ? null : file!.originalname,
            filePath: isLink ? null : file!.filename,
            fileMime: isLink ? null : file!.mimetype,
            fileSize: isLink ? null : file!.size,
            linkUrl: isLink ? linkUrl.trim() : null,
            studentNotes:
              typeof studentNotes === 'string' && studentNotes.trim()
                ? studentNotes.trim()
                : null,
            mentorFeedback: null,
            reviewedByUserId: null,
            reviewedAt: null,
            submittedAt: now,
            updatedAt: now,
          },
        })
        .returning();

      // Notify mentors
      const mentors = await db.select().from(users).where(eq(users.role, 'mentor'));
      for (const m of mentors) {
        await createNotification({
          userId: m.id,
          type: 'assignment_submitted',
          title: 'Assignment Submitted',
          message: `${req.studentProfile.fullName} submitted "${assignment.title}".`,
          relatedEntityType: 'assignment',
          relatedEntityId: assignment.id,
        });
      }

      res.json({ submission: saved[0] });
    } catch (error: any) {
      console.error('Failed to submit assignment:', error);
      res.status(500).json({ error: error.message || 'Failed to submit assignment.' });
    }
  }
);

export default router;
