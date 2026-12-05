import { Router, Response } from 'express';
import { db } from '../../db/index.ts';
import {
  studentProfiles,
  users,
  attendanceRecords,
  attendanceSessions,
  assignmentSubmissions,
  assignments,
} from '../../db/schema.ts';
import { and, desc, eq, ilike, or } from 'drizzle-orm';
import { AuthRequest, requireAuth, requireMentor } from '../../middleware/auth.ts';
import {
  backfillMissingStudentProfiles,
  calculateAttendanceMetrics,
} from '../dbHelpers.ts';

const router = Router();

router.get('/', requireAuth, requireMentor, async (req: AuthRequest, res: Response) => {
  try {
    await backfillMissingStudentProfiles();

    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status : 'all';
    const batch = typeof req.query.batch === 'string' ? req.query.batch.trim() : '';

    const conditions = [];
    if (q) {
      conditions.push(
        or(
          ilike(studentProfiles.fullName, `%${q}%`),
          ilike(studentProfiles.email, `%${q}%`),
          ilike(studentProfiles.studentCode, `%${q}%`)
        )
      );
    }
    if (status === 'active') {
      conditions.push(eq(studentProfiles.isActive, true));
    } else if (status === 'inactive') {
      conditions.push(eq(studentProfiles.isActive, false));
    }
    if (batch) {
      conditions.push(eq(studentProfiles.batch, batch));
    }

    const students =
      conditions.length > 0
        ? await db
            .select()
            .from(studentProfiles)
            .where(and(...conditions))
            .orderBy(studentProfiles.fullName)
        : await db.select().from(studentProfiles).orderBy(studentProfiles.fullName);

    const allRecords = await db
      .select({
        studentId: attendanceRecords.studentId,
        status: attendanceRecords.status,
        isExcluded: attendanceSessions.isExcluded,
      })
      .from(attendanceRecords)
      .innerJoin(
        attendanceSessions,
        eq(attendanceRecords.sessionId, attendanceSessions.id)
      );

    const recordsByStudent = new Map<
      number,
      Array<{ status: string; isExcluded: boolean }>
    >();
    for (const r of allRecords) {
      const list = recordsByStudent.get(r.studentId) || [];
      list.push({ status: r.status, isExcluded: r.isExcluded });
      recordsByStudent.set(r.studentId, list);
    }

    const enriched = students.map((s) => {
      const metrics = calculateAttendanceMetrics(
        recordsByStudent.get(s.id) || []
      );
      return {
        ...s,
        attendance: metrics,
      };
    });

    const batchesSet = new Set<string>();
    const allBatchRows = await db
      .select({ batch: studentProfiles.batch })
      .from(studentProfiles);
    for (const row of allBatchRows) {
      if (row.batch && row.batch.trim()) {
        batchesSet.add(row.batch.trim());
      }
    }

    res.json({
      students: enriched,
      batches: Array.from(batchesSet).sort(),
    });
  } catch (error: any) {
    console.error('Failed to list students:', error);
    res.status(500).json({ error: 'Failed to load student directory.' });
  }
});

router.post('/', requireAuth, requireMentor, async (req: AuthRequest, res: Response) => {
  try {
    const { fullName, email, studentCode, batch, startDate, contactNumber } =
      req.body || {};

    if (!fullName || typeof fullName !== 'string' || !fullName.trim()) {
      res.status(400).json({ error: 'Full name is required.' });
      return;
    }
    if (!email || typeof email !== 'string' || !email.includes('@')) {
      res.status(400).json({ error: 'Valid email address is required.' });
      return;
    }
    if (!studentCode || typeof studentCode !== 'string' || !studentCode.trim()) {
      res.status(400).json({ error: 'Student ID is required.' });
      return;
    }
    if (!startDate || typeof startDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      res.status(400).json({ error: 'Valid internship start date (YYYY-MM-DD) is required.' });
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const normalizedCode = studentCode.trim();

    const existingEmail = await db
      .select()
      .from(studentProfiles)
      .where(eq(studentProfiles.email, normalizedEmail))
      .limit(1);
    if (existingEmail.length > 0) {
      res.status(409).json({ error: 'A student with this email already exists.' });
      return;
    }

    const existingCode = await db
      .select()
      .from(studentProfiles)
      .where(eq(studentProfiles.studentCode, normalizedCode))
      .limit(1);
    if (existingCode.length > 0) {
      res.status(409).json({ error: 'A student with this Student ID already exists.' });
      return;
    }

    const linkedUser = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    const inserted = await db
      .insert(studentProfiles)
      .values({
        userId: linkedUser[0]?.id ?? null,
        fullName: fullName.trim(),
        email: normalizedEmail,
        studentCode: normalizedCode,
        batch: typeof batch === 'string' && batch.trim() ? batch.trim() : null,
        startDate,
        contactNumber:
          typeof contactNumber === 'string' && contactNumber.trim()
            ? contactNumber.trim()
            : null,
        isActive: true,
        createdByUserId: req.dbUser!.id,
      })
      .returning();

    res.status(201).json({ student: inserted[0] });
  } catch (error: any) {
    console.error('Failed to create student:', error);
    res.status(500).json({ error: 'Failed to register student.' });
  }
});

router.get('/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid student ID.' });
      return;
    }

    if (req.dbUser!.role !== 'mentor') {
      if (!req.studentProfile || req.studentProfile.id !== id) {
        res.status(403).json({ error: 'Forbidden: You can only view your own profile.' });
        return;
      }
    }

    const studentRows = await db
      .select()
      .from(studentProfiles)
      .where(eq(studentProfiles.id, id))
      .limit(1);

    if (studentRows.length === 0) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const student = studentRows[0];

    const records = await db
      .select({
        id: attendanceRecords.id,
        status: attendanceRecords.status,
        remark: attendanceRecords.remark,
        sessionId: attendanceSessions.id,
        sessionDate: attendanceSessions.sessionDate,
        sessionTitle: attendanceSessions.title,
        isExcluded: attendanceSessions.isExcluded,
      })
      .from(attendanceRecords)
      .innerJoin(
        attendanceSessions,
        eq(attendanceRecords.sessionId, attendanceSessions.id)
      )
      .where(eq(attendanceRecords.studentId, id))
      .orderBy(desc(attendanceSessions.sessionDate));

    const attendanceSummary = calculateAttendanceMetrics(records);

    const submissions = await db
      .select({
        id: assignmentSubmissions.id,
        assignmentId: assignmentSubmissions.assignmentId,
        assignmentTitle: assignments.title,
        deadline: assignments.deadline,
        status: assignmentSubmissions.status,
        submittedAt: assignmentSubmissions.submittedAt,
        mentorFeedback: assignmentSubmissions.mentorFeedback,
      })
      .from(assignmentSubmissions)
      .innerJoin(assignments, eq(assignmentSubmissions.assignmentId, assignments.id))
      .where(eq(assignmentSubmissions.studentId, id))
      .orderBy(desc(assignmentSubmissions.submittedAt));

    res.json({
      student,
      attendanceSummary,
      recentAttendance: records.slice(0, 15),
      submissions,
    });
  } catch (error: any) {
    console.error('Failed to load student profile:', error);
    res.status(500).json({ error: 'Failed to load student profile.' });
  }
});

router.patch('/:id', requireAuth, requireMentor, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid student ID.' });
      return;
    }

    const existing = await db
      .select()
      .from(studentProfiles)
      .where(eq(studentProfiles.id, id))
      .limit(1);
    if (existing.length === 0) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const { fullName, email, studentCode, batch, startDate, contactNumber, isActive } =
      req.body || {};

    const updatePayload: Record<string, any> = {
      updatedAt: new Date(),
    };

    if (typeof fullName === 'string' && fullName.trim()) {
      updatePayload.fullName = fullName.trim();
    }
    if (typeof email === 'string' && email.includes('@')) {
      const normalizedEmail = email.trim().toLowerCase();
      if (normalizedEmail !== existing[0].email) {
        const dup = await db
          .select()
          .from(studentProfiles)
          .where(eq(studentProfiles.email, normalizedEmail))
          .limit(1);
        if (dup.length > 0) {
          res.status(409).json({ error: 'Another student already uses this email.' });
          return;
        }
        updatePayload.email = normalizedEmail;
        const linkedUser = await db
          .select()
          .from(users)
          .where(eq(users.email, normalizedEmail))
          .limit(1);
        updatePayload.userId = linkedUser[0]?.id ?? null;
      }
    }
    if (typeof studentCode === 'string' && studentCode.trim()) {
      const normalizedCode = studentCode.trim();
      if (normalizedCode !== existing[0].studentCode) {
        const dup = await db
          .select()
          .from(studentProfiles)
          .where(eq(studentProfiles.studentCode, normalizedCode))
          .limit(1);
        if (dup.length > 0) {
          res.status(409).json({ error: 'Another student already uses this Student ID.' });
          return;
        }
        updatePayload.studentCode = normalizedCode;
      }
    }
    if (batch !== undefined) {
      updatePayload.batch = typeof batch === 'string' && batch.trim() ? batch.trim() : null;
    }
    if (typeof startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      updatePayload.startDate = startDate;
    }
    if (contactNumber !== undefined) {
      updatePayload.contactNumber =
        typeof contactNumber === 'string' && contactNumber.trim()
          ? contactNumber.trim()
          : null;
    }
    if (typeof isActive === 'boolean') {
      updatePayload.isActive = isActive;
    }

    const updated = await db
      .update(studentProfiles)
      .set(updatePayload)
      .where(eq(studentProfiles.id, id))
      .returning();

    res.json({ student: updated[0] });
  } catch (error: any) {
    console.error('Failed to update student:', error);
    res.status(500).json({ error: 'Failed to update student details.' });
  }
});

export default router;
