import { Router, Response } from 'express';
import { db } from '../../db/index.ts';
import {
  attendanceAuditLogs,
  attendanceRecords,
  attendanceSessions,
  sessionParticipants,
  studentProfiles,
} from '../../db/schema.ts';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { AuthRequest, requireAuth, requireMentor } from '../../middleware/auth.ts';
import {
  calculateAttendanceMetrics,
  createNotification,
  getPortalSettings,
} from '../dbHelpers.ts';

const router = Router();
const VALID_STATUSES = new Set(['present', 'absent']);

function isValidDateStr(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

router.get('/session', requireAuth, requireMentor, async (req: AuthRequest, res: Response) => {
  try {
    const requestedSessionId = req.query.sessionId ? Number(req.query.sessionId) : null;
    const dateParam = req.query.date;
    let sessionDate = isValidDateStr(dateParam)
      ? dateParam
      : new Date().toISOString().slice(0, 10);

    let session = null;
    if (requestedSessionId && Number.isInteger(requestedSessionId) && requestedSessionId > 0) {
      const byId = await db
        .select()
        .from(attendanceSessions)
        .where(eq(attendanceSessions.id, requestedSessionId))
        .limit(1);
      if (byId.length === 0) {
        res.status(404).json({ error: 'Session not found.' });
        return;
      }
      session = byId[0];
      sessionDate = session.sessionDate;
    }

    const sessionsForDate = await db
      .select()
      .from(attendanceSessions)
      .where(eq(attendanceSessions.sessionDate, sessionDate))
      .orderBy(asc(attendanceSessions.startTime), asc(attendanceSessions.id));

    if (!session && sessionsForDate.length > 0) {
      session = sessionsForDate[0];
    }

    const settings = await getPortalSettings();

    const allStudents = await db
      .select()
      .from(studentProfiles)
      .orderBy(studentProfiles.fullName);

    const recordMap = new Map<
      number,
      { id: number; status: string; remark: string | null }
    >();
    const participantIds = new Set<number>();

    if (session) {
      const existingRecords = await db
        .select()
        .from(attendanceRecords)
        .where(eq(attendanceRecords.sessionId, session.id));
      for (const r of existingRecords) {
        recordMap.set(r.studentId, {
          id: r.id,
          status: r.status,
          remark: r.remark,
        });
      }

      const participants = await db
        .select({ studentId: sessionParticipants.studentId })
        .from(sessionParticipants)
        .where(eq(sessionParticipants.sessionId, session.id));
      for (const p of participants) {
        participantIds.add(p.studentId);
      }
    }

    const rosterStudents = session
      ? allStudents.filter((s) => participantIds.has(s.id) || recordMap.has(s.id))
      : allStudents.filter((s) => s.isActive);

    const roster = rosterStudents.map((s) => {
      const rec = recordMap.get(s.id);
      return {
        studentId: s.id,
        fullName: s.fullName,
        email: s.email,
        studentCode: s.studentCode,
        batch: s.batch,
        isActive: s.isActive,
        recordId: rec?.id ?? null,
        status: rec?.status ?? 'present',
        remark: rec?.remark ?? '',
      };
    });

    res.json({
      sessionDate,
      sessionsForDate,
      session: session || {
        id: null,
        sessionDate,
        title: settings.sessionDefaultTitle,
        startTime: null,
        endTime: null,
        assignToAll: true,
        isExcluded: false,
        notes: '',
      },
      hasSavedSession: Boolean(session),
      roster,
    });
  } catch (error: any) {
    console.error('Failed to fetch attendance session:', error);
    res.status(500).json({ error: 'Failed to load attendance session.' });
  }
});

router.post('/session', requireAuth, requireMentor, async (req: AuthRequest, res: Response) => {
  try {
    const { sessionId, sessionDate, title, startTime, endTime, isExcluded, notes, records } =
      req.body || {};

    if (!isValidDateStr(sessionDate)) {
      res.status(400).json({ error: 'Valid session date (YYYY-MM-DD) is required.' });
      return;
    }
    if (!Array.isArray(records) || records.length === 0) {
      res.status(400).json({ error: 'Attendance records are required.' });
      return;
    }

    // Deduplicate by studentId to guarantee no duplicate records per student & session
    const deduped = new Map<
      number,
      { studentId: number; status: string; remark: string | null }
    >();
    for (const item of records) {
      const studentId = Number(item?.studentId);
      const status = typeof item?.status === 'string' ? item.status.toLowerCase() : '';
      if (!Number.isInteger(studentId) || studentId <= 0 || !VALID_STATUSES.has(status)) {
        res.status(400).json({
          error: 'Invalid student ID or attendance status. Allowed statuses: present, absent.',
        });
        return;
      }
      deduped.set(studentId, {
        studentId,
        status,
        remark:
          typeof item?.remark === 'string' && item.remark.trim()
            ? item.remark.trim()
            : null,
      });
    }

    const settings = await getPortalSettings();
    const sessionTitle =
      typeof title === 'string' && title.trim()
        ? title.trim()
        : settings.sessionDefaultTitle;

    const parsedSessionId =
      sessionId !== undefined && sessionId !== null ? Number(sessionId) : null;

    if (parsedSessionId !== null && (!Number.isInteger(parsedSessionId) || parsedSessionId <= 0)) {
      res.status(400).json({ error: 'Invalid session ID.' });
      return;
    }

    const result = await db.transaction(async (tx) => {
      let session: typeof attendanceSessions.$inferSelect;
      if (parsedSessionId) {
        const existingRows = await tx
          .select()
          .from(attendanceSessions)
          .where(eq(attendanceSessions.id, parsedSessionId))
          .limit(1);
        if (existingRows.length === 0) {
          throw new Error('SESSION_NOT_FOUND');
        }

        const participants = await tx
          .select({ studentId: sessionParticipants.studentId })
          .from(sessionParticipants)
          .where(eq(sessionParticipants.sessionId, parsedSessionId));
        const allowed = new Set(participants.map((p) => p.studentId));
        for (const sid of deduped.keys()) {
          if (!allowed.has(sid)) {
            throw new Error(`UNASSIGNED_STUDENT:${sid}`);
          }
        }

        const updated = await tx
          .update(attendanceSessions)
          .set({
            title: sessionTitle,
            isExcluded: Boolean(isExcluded),
            notes: typeof notes === 'string' && notes.trim() ? notes.trim() : existingRows[0].notes,
            updatedAt: new Date(),
          })
          .where(eq(attendanceSessions.id, parsedSessionId))
          .returning();
        session = updated[0];
      } else {
        const inserted = await tx
          .insert(attendanceSessions)
          .values({
            sessionDate,
            title: sessionTitle,
            startTime: typeof startTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(startTime) ? startTime : null,
            endTime: typeof endTime === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(endTime) ? endTime : null,
            assignToAll: true,
            isExcluded: Boolean(isExcluded),
            notes: typeof notes === 'string' && notes.trim() ? notes.trim() : null,
            createdByUserId: req.dbUser!.id,
          })
          .returning();
        session = inserted[0];

        const activeStudents = await tx
          .select({ id: studentProfiles.id })
          .from(studentProfiles)
          .where(eq(studentProfiles.isActive, true));
        const participantSet = new Set<number>([
          ...activeStudents.map((s) => s.id),
          ...deduped.keys(),
        ]);
        if (participantSet.size > 0) {
          await tx
            .insert(sessionParticipants)
            .values(
              Array.from(participantSet).map((sid) => ({
                sessionId: session.id,
                studentId: sid,
              }))
            )
            .onConflictDoNothing();
        }
      }

      const prevRecords = await tx
        .select()
        .from(attendanceRecords)
        .where(eq(attendanceRecords.sessionId, session.id));
      const prevByStudent = new Map(prevRecords.map((r) => [r.studentId, r]));

      const newlyAbsentStudentIds: number[] = [];

      for (const rec of deduped.values()) {
        const prev = prevByStudent.get(rec.studentId);

        await tx
          .insert(attendanceRecords)
          .values({
            sessionId: session.id,
            studentId: rec.studentId,
            status: rec.status,
            remark: rec.remark,
            markedByUserId: req.dbUser!.id,
          })
          .onConflictDoUpdate({
            target: [attendanceRecords.sessionId, attendanceRecords.studentId],
            set: {
              status: rec.status,
              remark: rec.remark,
              markedByUserId: req.dbUser!.id,
              updatedAt: new Date(),
            },
          });

        const prevStatus = prev?.status ?? null;
        const prevRemark = prev?.remark ?? null;
        if (!prev || prevStatus !== rec.status || (prevRemark || '') !== (rec.remark || '')) {
          await tx.insert(attendanceAuditLogs).values({
            sessionId: session.id,
            studentId: rec.studentId,
            previousStatus: prevStatus,
            newStatus: rec.status,
            previousRemark: prevRemark,
            newRemark: rec.remark,
            changedByUserId: req.dbUser!.id,
          });
        }

        if (rec.status === 'absent' && prevStatus !== 'absent' && !session.isExcluded) {
          newlyAbsentStudentIds.push(rec.studentId);
        }
      }

      return { session, newlyAbsentStudentIds };
    });

    if (result.newlyAbsentStudentIds.length > 0) {
      const students = await db
        .select()
        .from(studentProfiles)
        .where(inArray(studentProfiles.id, result.newlyAbsentStudentIds));
      for (const student of students) {
        if (student.userId) {
          await createNotification({
            userId: student.userId,
            type: 'marked_absent',
            title: 'Marked Absent',
            message: `You were marked absent for "${result.session.title}" on ${result.session.sessionDate}.`,
            relatedEntityType: 'attendance',
            relatedEntityId: result.session.id,
          });
        }
      }
    }

    res.json({
      session: result.session,
      savedCount: deduped.size,
    });
  } catch (error: any) {
    if (error?.message === 'SESSION_NOT_FOUND') {
      res.status(404).json({ error: 'Selected session was not found.' });
      return;
    }
    if (typeof error?.message === 'string' && error.message.startsWith('UNASSIGNED_STUDENT:')) {
      const sid = error.message.split(':')[1];
      res.status(400).json({
        error: `Student ID ${sid} is not assigned to this session.`,
      });
      return;
    }
    console.error('Failed to save attendance session:', error);
    res.status(500).json({ error: 'Failed to save attendance session.' });
  }
});

router.get('/absent', requireAuth, requireMentor, async (req: AuthRequest, res: Response) => {
  try {
    const range = typeof req.query.range === 'string' ? req.query.range : 'month';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const customStart = req.query.startDate;
    const customEnd = req.query.endDate;

    const today = new Date();
    const todayStr = today.toISOString().slice(0, 10);

    let startDateStr: string | null = null;
    let endDateStr: string | null = todayStr;

    if (range === 'today') {
      startDateStr = todayStr;
      endDateStr = todayStr;
    } else if (range === 'week') {
      const weekAgo = new Date(today);
      weekAgo.setDate(today.getDate() - 6);
      startDateStr = weekAgo.toISOString().slice(0, 10);
    } else if (range === 'month') {
      startDateStr = `${todayStr.slice(0, 7)}-01`;
    } else if (range === 'custom') {
      startDateStr = isValidDateStr(customStart) ? customStart : null;
      endDateStr = isValidDateStr(customEnd) ? customEnd : null;
    } else if (range === 'all') {
      startDateStr = null;
      endDateStr = null;
    }

    const settings = await getPortalSettings();

    const allAbsentRows = await db
      .select({
        recordId: attendanceRecords.id,
        sessionId: attendanceSessions.id,
        studentId: studentProfiles.id,
        studentName: studentProfiles.fullName,
        studentEmail: studentProfiles.email,
        studentCode: studentProfiles.studentCode,
        batch: studentProfiles.batch,
        sessionDate: attendanceSessions.sessionDate,
        sessionTitle: attendanceSessions.title,
        startTime: attendanceSessions.startTime,
        endTime: attendanceSessions.endTime,
        remark: attendanceRecords.remark,
      })
      .from(attendanceRecords)
      .innerJoin(
        attendanceSessions,
        eq(attendanceRecords.sessionId, attendanceSessions.id)
      )
      .innerJoin(studentProfiles, eq(attendanceRecords.studentId, studentProfiles.id))
      .where(
        and(
          eq(attendanceRecords.status, 'absent'),
          eq(attendanceSessions.isExcluded, false)
        )
      )
      .orderBy(desc(attendanceSessions.sessionDate), desc(attendanceRecords.id));

    const totalsByStudent = new Map<number, { count: number; lastDate: string }>();
    for (const row of allAbsentRows) {
      const prev = totalsByStudent.get(row.studentId);
      if (!prev) {
        totalsByStudent.set(row.studentId, { count: 1, lastDate: row.sessionDate });
      } else {
        prev.count += 1;
        if (row.sessionDate > prev.lastDate) {
          prev.lastDate = row.sessionDate;
        }
      }
    }

    const filteredRows = allAbsentRows
      .filter((row) => {
        if (startDateStr && row.sessionDate < startDateStr) return false;
        if (endDateStr && row.sessionDate > endDateStr) return false;
        if (q) {
          const hay = `${row.studentName} ${row.studentEmail} ${row.studentCode} ${row.sessionTitle} ${row.remark || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map((row) => {
        const stats = totalsByStudent.get(row.studentId)!;
        return {
          ...row,
          totalAbsences: stats.count,
          lastAbsentDate: stats.lastDate,
          isFrequentAbsentee: stats.count >= settings.frequentAbsenceThreshold,
        };
      });

    res.json({
      records: filteredRows,
      frequentAbsenceThreshold: settings.frequentAbsenceThreshold,
      dateRange: { startDate: startDateStr, endDate: endDateStr },
    });
  } catch (error: any) {
    console.error('Failed to fetch absent records:', error);
    res.status(500).json({ error: 'Failed to load absent student records.' });
  }
});

router.get('/history', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    let targetStudentId: number | null = null;

    if (req.dbUser!.role === 'mentor') {
      if (req.query.studentId) {
        targetStudentId = Number(req.query.studentId);
      } else {
        const firstStudent = await db
          .select()
          .from(studentProfiles)
          .orderBy(studentProfiles.fullName)
          .limit(1);
        targetStudentId = firstStudent[0]?.id ?? null;
      }
    } else {
      if (!req.studentProfile) {
        res.json({
          student: null,
          summary: {
            totalSessions: 0,
            eligibleSessions: 0,
            presentCount: 0,
            absentCount: 0,
            attendancePercentage: 0,
          },
          records: [],
          studentsList: [],
        });
        return;
      }
      if (req.query.studentId && Number(req.query.studentId) !== req.studentProfile.id) {
        res.status(403).json({
          error: 'Forbidden: Students can only view their own attendance history.',
        });
        return;
      }
      targetStudentId = req.studentProfile.id;
    }

    const studentsList =
      req.dbUser!.role === 'mentor'
        ? await db
            .select({
              id: studentProfiles.id,
              fullName: studentProfiles.fullName,
              studentCode: studentProfiles.studentCode,
              email: studentProfiles.email,
            })
            .from(studentProfiles)
            .orderBy(studentProfiles.fullName)
        : [];

    if (!targetStudentId) {
      res.json({
        student: null,
        summary: {
          totalSessions: 0,
          eligibleSessions: 0,
          presentCount: 0,
          absentCount: 0,
          attendancePercentage: 0,
        },
        records: [],
        studentsList,
      });
      return;
    }

    const studentRows = await db
      .select()
      .from(studentProfiles)
      .where(eq(studentProfiles.id, targetStudentId))
      .limit(1);

    if (studentRows.length === 0) {
      res.status(404).json({ error: 'Student not found.' });
      return;
    }

    const records = await db
      .select({
        id: attendanceRecords.id,
        sessionId: attendanceSessions.id,
        sessionDate: attendanceSessions.sessionDate,
        sessionTitle: attendanceSessions.title,
        startTime: attendanceSessions.startTime,
        endTime: attendanceSessions.endTime,
        isExcluded: attendanceSessions.isExcluded,
        status: attendanceRecords.status,
        remark: attendanceRecords.remark,
      })
      .from(attendanceRecords)
      .innerJoin(
        attendanceSessions,
        eq(attendanceRecords.sessionId, attendanceSessions.id)
      )
      .where(eq(attendanceRecords.studentId, targetStudentId))
      .orderBy(desc(attendanceSessions.sessionDate), desc(attendanceRecords.id));

    const summary = calculateAttendanceMetrics(records);

    res.json({
      student: studentRows[0],
      summary,
      records,
      studentsList,
    });
  } catch (error: any) {
    console.error('Failed to fetch attendance history:', error);
    res.status(500).json({ error: 'Failed to load attendance history.' });
  }
});

export default router;
