import { Router, Response } from 'express';
import { db } from '../../db/index.ts';
import {
  attendanceAuditLogs,
  attendanceRecords,
  attendanceSessions,
  sessionParticipants,
  studentProfiles,
  users,
} from '../../db/schema.ts';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { AuthRequest, requireAuth, requireMentor } from '../../middleware/auth.ts';
import { createNotification } from '../dbHelpers.ts';

const router = Router();
const VALID_STATUSES = new Set(['present', 'absent']);

function isValidDateStr(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function isValidTimeStr(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function normalizeOptionalTime(value: unknown): { valid: boolean; value: string | null } {
  if (value === undefined || value === null || value === '') {
    return { valid: true, value: null };
  }
  if (isValidTimeStr(value)) {
    return { valid: true, value };
  }
  return { valid: false, value: null };
}

export function computeSessionStatus(params: {
  sessionDate: string;
  endTime?: string | null;
  markedCount: number;
}): 'completed' | 'upcoming' {
  if (params.markedCount > 0) {
    return 'completed';
  }
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  if (params.sessionDate < todayStr) {
    return 'completed';
  }
  if (params.sessionDate > todayStr) {
    return 'upcoming';
  }
  if (params.endTime) {
    const nowTime = `${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;
    if (params.endTime < nowTime) {
      return 'completed';
    }
  }
  return 'upcoming';
}

router.get('/', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const dateFilter = isValidDateStr(req.query.date) ? req.query.date : '';
    const sessionNameFilter =
      typeof req.query.sessionName === 'string' ? req.query.sessionName.trim().toLowerCase() : '';
    const statusFilter =
      typeof req.query.status === 'string' ? req.query.status.toLowerCase() : 'all';

    const allSessions = await db
      .select()
      .from(attendanceSessions)
      .orderBy(desc(attendanceSessions.sessionDate), desc(attendanceSessions.id));

    const allParticipants = await db.select().from(sessionParticipants);
    const allRecords = await db.select().from(attendanceRecords);

    const participantsBySession = new Map<number, Set<number>>();
    for (const p of allParticipants) {
      let set = participantsBySession.get(p.sessionId);
      if (!set) {
        set = new Set<number>();
        participantsBySession.set(p.sessionId, set);
      }
      set.add(p.studentId);
    }

    const recordsBySession = new Map<number, typeof allRecords>();
    for (const r of allRecords) {
      const list = recordsBySession.get(r.sessionId) || [];
      list.push(r);
      recordsBySession.set(r.sessionId, list);
    }

    const isMentor = req.dbUser!.role === 'mentor';
    const studentId = req.studentProfile?.id ?? null;

    if (!isMentor && !studentId) {
      res.json({
        sessions: [],
        distinctSessionNames: [],
        summary: {
          totalSessions: 0,
          upcomingCount: 0,
          completedCount: 0,
          sessionsToday: 0,
        },
      });
      return;
    }

    const distinctNamesSet = new Set<string>();
    const todayStr = new Date().toISOString().slice(0, 10);

    const enriched = allSessions
      .filter((s) => {
        if (!isMentor) {
          const participantSet = participantsBySession.get(s.id);
          return Boolean(participantSet && participantSet.has(studentId!));
        }
        return true;
      })
      .map((s) => {
        distinctNamesSet.add(s.title);
        const participantSet = participantsBySession.get(s.id) || new Set<number>();
        const recs = recordsBySession.get(s.id) || [];

        let presentCount = 0;
        let absentCount = 0;
        let myStatus: string | null = null;
        let myRemark: string | null = null;

        for (const r of recs) {
          if (r.status === 'present') presentCount += 1;
          else if (r.status === 'absent') absentCount += 1;
          if (studentId && r.studentId === studentId) {
            myStatus = r.status;
            myRemark = r.remark;
          }
        }

        const totalAssigned = participantSet.size;
        const markedCount = presentCount + absentCount;
        const attendancePercentage =
          markedCount > 0 ? Math.round((presentCount / markedCount) * 1000) / 10 : 0;
        const sessionStatus = computeSessionStatus({
          sessionDate: s.sessionDate,
          endTime: s.endTime,
          markedCount,
        });

        return {
          id: s.id,
          title: s.title,
          sessionDate: s.sessionDate,
          startTime: s.startTime,
          endTime: s.endTime,
          notes: s.notes,
          assignToAll: s.assignToAll,
          isExcluded: s.isExcluded,
          createdAt: s.createdAt,
          updatedAt: s.updatedAt,
          totalAssigned: isMentor ? totalAssigned : 1,
          presentCount: isMentor ? presentCount : myStatus === 'present' ? 1 : 0,
          absentCount: isMentor ? absentCount : myStatus === 'absent' ? 1 : 0,
          markedCount: isMentor ? markedCount : myStatus ? 1 : 0,
          attendancePercentage: isMentor
            ? attendancePercentage
            : myStatus === 'present'
            ? 100
            : 0,
          sessionStatus,
          ...(isMentor ? {} : { myStatus, myRemark }),
        };
      });

    const summary = {
      totalSessions: enriched.length,
      upcomingCount: enriched.filter((s) => s.sessionStatus === 'upcoming').length,
      completedCount: enriched.filter((s) => s.sessionStatus === 'completed').length,
      sessionsToday: enriched.filter((s) => s.sessionDate === todayStr).length,
    };

    const filtered = enriched.filter((s) => {
      if (dateFilter && s.sessionDate !== dateFilter) return false;
      if (sessionNameFilter && s.title.toLowerCase() !== sessionNameFilter) return false;
      if (statusFilter === 'upcoming' && s.sessionStatus !== 'upcoming') return false;
      if (statusFilter === 'completed' && s.sessionStatus !== 'completed') return false;
      if (q) {
        const hay = `${s.title} ${s.notes || ''} ${s.sessionDate}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    res.json({
      sessions: filtered,
      distinctSessionNames: Array.from(distinctNamesSet).sort(),
      summary,
    });
  } catch (error: any) {
    console.error('Failed to list sessions:', error);
    res.status(500).json({ error: 'Failed to load sessions.' });
  }
});

router.post('/', requireAuth, requireMentor, async (req: AuthRequest, res: Response) => {
  try {
    const body = req.body || {};
    const rawTitle =
      typeof body.title === 'string'
        ? body.title
        : typeof body.sessionName === 'string'
        ? body.sessionName
        : '';
    const title = rawTitle.trim();
    const sessionDate = body.sessionDate;
    const rawDescription =
      typeof body.description === 'string'
        ? body.description
        : typeof body.notes === 'string'
        ? body.notes
        : '';
    const notes = rawDescription.trim() || null;
    const assignToAll = body.assignToAll !== false;
    const isExcluded = Boolean(body.isExcluded);

    if (!title || title.length > 160) {
      res.status(400).json({ error: 'Session name is required (max 160 characters).' });
      return;
    }
    if (!isValidDateStr(sessionDate)) {
      res.status(400).json({ error: 'Valid session date (YYYY-MM-DD) is required.' });
      return;
    }

    const startCheck = normalizeOptionalTime(body.startTime);
    const endCheck = normalizeOptionalTime(body.endTime);
    if (!startCheck.valid || !endCheck.valid) {
      res.status(400).json({ error: 'Start time and end time must use HH:MM format.' });
      return;
    }
    if (startCheck.value && endCheck.value && endCheck.value < startCheck.value) {
      res.status(400).json({ error: 'End time cannot be earlier than start time.' });
      return;
    }

    let participantIds: number[] = [];
    if (assignToAll) {
      const activeStudents = await db
        .select({ id: studentProfiles.id })
        .from(studentProfiles)
        .where(eq(studentProfiles.isActive, true));
      participantIds = activeStudents.map((s) => s.id);
    } else {
      const rawIds: unknown[] = Array.isArray(body.studentIds) ? body.studentIds : [];
      const uniqueIds = Array.from(
        new Set(rawIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))
      );
      if (uniqueIds.length === 0) {
        res.status(400).json({
          error: 'Select at least one student when assigning specific students.',
        });
        return;
      }
      const existingStudents = await db
        .select({ id: studentProfiles.id })
        .from(studentProfiles)
        .where(inArray(studentProfiles.id, uniqueIds));
      if (existingStudents.length !== uniqueIds.length) {
        res.status(400).json({ error: 'One or more selected students do not exist.' });
        return;
      }
      participantIds = uniqueIds;
    }

    const created = await db.transaction(async (tx) => {
      const inserted = await tx
        .insert(attendanceSessions)
        .values({
          title,
          sessionDate,
          startTime: startCheck.value,
          endTime: endCheck.value,
          assignToAll,
          isExcluded,
          notes,
          createdByUserId: req.dbUser!.id,
        })
        .returning();

      const session = inserted[0];
      if (participantIds.length > 0) {
        await tx
          .insert(sessionParticipants)
          .values(
            participantIds.map((studentId) => ({
              sessionId: session.id,
              studentId,
            }))
          )
          .onConflictDoNothing();
      }
      return session;
    });

    res.status(201).json({
      session: {
        ...created,
        totalAssigned: participantIds.length,
        presentCount: 0,
        absentCount: 0,
        markedCount: 0,
        attendancePercentage: 0,
        sessionStatus: computeSessionStatus({
          sessionDate: created.sessionDate,
          endTime: created.endTime,
          markedCount: 0,
        }),
      },
    });
  } catch (error: any) {
    console.error('Failed to create session:', error);
    res.status(500).json({ error: 'Failed to create session.' });
  }
});

router.get('/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid session ID.' });
      return;
    }

    const sessionRows = await db
      .select()
      .from(attendanceSessions)
      .where(eq(attendanceSessions.id, id))
      .limit(1);

    if (sessionRows.length === 0) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }
    const session = sessionRows[0];
    const isMentor = req.dbUser!.role === 'mentor';

    const participants = await db
      .select({
        participantId: sessionParticipants.id,
        studentId: studentProfiles.id,
        fullName: studentProfiles.fullName,
        email: studentProfiles.email,
        studentCode: studentProfiles.studentCode,
        batch: studentProfiles.batch,
        isActive: studentProfiles.isActive,
      })
      .from(sessionParticipants)
      .innerJoin(studentProfiles, eq(sessionParticipants.studentId, studentProfiles.id))
      .where(eq(sessionParticipants.sessionId, id))
      .orderBy(studentProfiles.fullName);

    if (!isMentor) {
      const sid = req.studentProfile?.id;
      const myEntry = participants.find((p) => p.studentId === sid);
      if (!myEntry) {
        res.status(403).json({ error: 'Forbidden: You are not assigned to this session.' });
        return;
      }

      const myRecord = await db
        .select()
        .from(attendanceRecords)
        .where(
          and(
            eq(attendanceRecords.sessionId, id),
            eq(attendanceRecords.studentId, sid!)
          )
        )
        .limit(1);

      const rec = myRecord[0] || null;
      const status = rec?.status ?? null;
      const markedCount = rec ? 1 : 0;

      res.json({
        session,
        stats: {
          totalAssigned: 1,
          presentCount: status === 'present' ? 1 : 0,
          absentCount: status === 'absent' ? 1 : 0,
          unmarkedCount: rec ? 0 : 1,
          markedCount,
          attendancePercentage: status === 'present' ? 100 : 0,
          sessionStatus: computeSessionStatus({
            sessionDate: session.sessionDate,
            endTime: session.endTime,
            markedCount,
          }),
        },
        roster: [
          {
            studentId: myEntry.studentId,
            fullName: myEntry.fullName,
            email: myEntry.email,
            studentCode: myEntry.studentCode,
            batch: myEntry.batch,
            isActive: myEntry.isActive,
            recordId: rec?.id ?? null,
            status: status ?? 'unmarked',
            remark: rec?.remark ?? '',
          },
        ],
        auditLogs: [],
      });
      return;
    }

    const existingRecords = await db
      .select()
      .from(attendanceRecords)
      .where(eq(attendanceRecords.sessionId, id));

    const recordMap = new Map<number, typeof existingRecords[0]>();
    for (const r of existingRecords) {
      recordMap.set(r.studentId, r);
    }

    const roster = participants.map((p) => {
      const rec = recordMap.get(p.studentId);
      return {
        studentId: p.studentId,
        fullName: p.fullName,
        email: p.email,
        studentCode: p.studentCode,
        batch: p.batch,
        isActive: p.isActive,
        recordId: rec?.id ?? null,
        status: (rec?.status as 'present' | 'absent' | undefined) ?? 'present',
        isMarked: Boolean(rec),
        remark: rec?.remark ?? '',
      };
    });

    const presentCount = existingRecords.filter((r) => r.status === 'present').length;
    const absentCount = existingRecords.filter((r) => r.status === 'absent').length;
    const markedCount = presentCount + absentCount;
    const totalAssigned = participants.length;
    const attendancePercentage =
      markedCount > 0 ? Math.round((presentCount / markedCount) * 1000) / 10 : 0;

    const auditLogs = await db
      .select({
        id: attendanceAuditLogs.id,
        studentId: attendanceAuditLogs.studentId,
        studentName: studentProfiles.fullName,
        studentCode: studentProfiles.studentCode,
        previousStatus: attendanceAuditLogs.previousStatus,
        newStatus: attendanceAuditLogs.newStatus,
        previousRemark: attendanceAuditLogs.previousRemark,
        newRemark: attendanceAuditLogs.newRemark,
        changedByName: users.fullName,
        createdAt: attendanceAuditLogs.createdAt,
      })
      .from(attendanceAuditLogs)
      .innerJoin(studentProfiles, eq(attendanceAuditLogs.studentId, studentProfiles.id))
      .innerJoin(users, eq(attendanceAuditLogs.changedByUserId, users.id))
      .where(eq(attendanceAuditLogs.sessionId, id))
      .orderBy(desc(attendanceAuditLogs.createdAt));

    res.json({
      session,
      stats: {
        totalAssigned,
        presentCount,
        absentCount,
        unmarkedCount: Math.max(0, totalAssigned - markedCount),
        markedCount,
        attendancePercentage,
        sessionStatus: computeSessionStatus({
          sessionDate: session.sessionDate,
          endTime: session.endTime,
          markedCount,
        }),
      },
      roster,
      auditLogs,
    });
  } catch (error: any) {
    console.error('Failed to fetch session details:', error);
    res.status(500).json({ error: 'Failed to load session details.' });
  }
});

router.patch('/:id', requireAuth, requireMentor, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid session ID.' });
      return;
    }

    const existingRows = await db
      .select()
      .from(attendanceSessions)
      .where(eq(attendanceSessions.id, id))
      .limit(1);
    if (existingRows.length === 0) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }
    const existing = existingRows[0];

    const body = req.body || {};
    const updatePayload: Record<string, any> = { updatedAt: new Date() };

    const rawTitle =
      typeof body.title === 'string'
        ? body.title
        : typeof body.sessionName === 'string'
        ? body.sessionName
        : undefined;
    if (rawTitle !== undefined) {
      const trimmed = rawTitle.trim();
      if (!trimmed || trimmed.length > 160) {
        res.status(400).json({ error: 'Session name must be between 1 and 160 characters.' });
        return;
      }
      updatePayload.title = trimmed;
    }

    if (body.sessionDate !== undefined) {
      if (!isValidDateStr(body.sessionDate)) {
        res.status(400).json({ error: 'Valid session date (YYYY-MM-DD) is required.' });
        return;
      }
      updatePayload.sessionDate = body.sessionDate;
    }

    const nextStart =
      body.startTime !== undefined ? normalizeOptionalTime(body.startTime) : { valid: true, value: existing.startTime };
    const nextEnd =
      body.endTime !== undefined ? normalizeOptionalTime(body.endTime) : { valid: true, value: existing.endTime };

    if (!nextStart.valid || !nextEnd.valid) {
      res.status(400).json({ error: 'Start time and end time must use HH:MM format.' });
      return;
    }
    if (nextStart.value && nextEnd.value && nextEnd.value < nextStart.value) {
      res.status(400).json({ error: 'End time cannot be earlier than start time.' });
      return;
    }

    if (body.startTime !== undefined) updatePayload.startTime = nextStart.value;
    if (body.endTime !== undefined) updatePayload.endTime = nextEnd.value;

    const rawDesc =
      body.description !== undefined ? body.description : body.notes;
    if (rawDesc !== undefined) {
      updatePayload.notes =
        typeof rawDesc === 'string' && rawDesc.trim() ? rawDesc.trim() : null;
    }
    if (typeof body.isExcluded === 'boolean') {
      updatePayload.isExcluded = body.isExcluded;
    }
    if (typeof body.assignToAll === 'boolean') {
      updatePayload.assignToAll = body.assignToAll;
    }

    const updatedSession = await db.transaction(async (tx) => {
      const rows = await tx
        .update(attendanceSessions)
        .set(updatePayload)
        .where(eq(attendanceSessions.id, id))
        .returning();
      const session = rows[0];

      if (body.assignToAll === true) {
        const activeStudents = await tx
          .select({ id: studentProfiles.id })
          .from(studentProfiles)
          .where(eq(studentProfiles.isActive, true));
        if (activeStudents.length > 0) {
          await tx
            .insert(sessionParticipants)
            .values(
              activeStudents.map((s) => ({
                sessionId: id,
                studentId: s.id,
              }))
            )
            .onConflictDoNothing();
        }
      } else if (Array.isArray(body.studentIds)) {
        const desiredIds = Array.from(
          new Set(
            body.studentIds
              .map((sid: unknown) => Number(sid))
              .filter((sid: number) => Number.isInteger(sid) && sid > 0)
          )
        ) as number[];

        if (desiredIds.length === 0) {
          throw new Error('EMPTY_PARTICIPANTS');
        }

        // Preserve any students who already have saved attendance records for this session
        const recorded = await tx
          .select({ studentId: attendanceRecords.studentId })
          .from(attendanceRecords)
          .where(eq(attendanceRecords.sessionId, id));
        const recordedIds = new Set(recorded.map((r) => r.studentId));
        const finalSet = new Set<number>([...desiredIds, ...recordedIds]);

        const currentParticipants = await tx
          .select()
          .from(sessionParticipants)
          .where(eq(sessionParticipants.sessionId, id));
        const toRemove = currentParticipants
          .map((p) => p.studentId)
          .filter((sid) => !finalSet.has(sid));

        if (toRemove.length > 0) {
          await tx
            .delete(sessionParticipants)
            .where(
              and(
                eq(sessionParticipants.sessionId, id),
                inArray(sessionParticipants.studentId, toRemove)
              )
            );
        }

        await tx
          .insert(sessionParticipants)
          .values(
            Array.from(finalSet).map((studentId) => ({
              sessionId: id,
              studentId,
            }))
          )
          .onConflictDoNothing();
      }

      return session;
    });

    res.json({ session: updatedSession });
  } catch (error: any) {
    if (error?.message === 'EMPTY_PARTICIPANTS') {
      res.status(400).json({ error: 'Select at least one student for this session.' });
      return;
    }
    console.error('Failed to update session:', error);
    res.status(500).json({ error: 'Failed to update session.' });
  }
});

router.delete('/:id', requireAuth, requireMentor, async (req: AuthRequest, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid session ID.' });
      return;
    }

    const deleted = await db
      .delete(attendanceSessions)
      .where(eq(attendanceSessions.id, id))
      .returning();

    if (deleted.length === 0) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }

    res.json({ deletedId: id });
  } catch (error: any) {
    console.error('Failed to delete session:', error);
    res.status(500).json({ error: 'Failed to delete session.' });
  }
});

router.post(
  '/:id/attendance',
  requireAuth,
  requireMentor,
  async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid session ID.' });
        return;
      }

      const sessionRows = await db
        .select()
        .from(attendanceSessions)
        .where(eq(attendanceSessions.id, id))
        .limit(1);
      if (sessionRows.length === 0) {
        res.status(404).json({ error: 'Session not found.' });
        return;
      }
      const session = sessionRows[0];

      const { records } = req.body || {};
      if (!Array.isArray(records) || records.length === 0) {
        res.status(400).json({ error: 'Attendance records are required.' });
        return;
      }

      const deduped = new Map<
        number,
        { studentId: number; status: string; remark: string | null }
      >();
      for (const item of records) {
        const studentId = Number(item?.studentId);
        const status = typeof item?.status === 'string' ? item.status.toLowerCase() : '';
        if (!Number.isInteger(studentId) || studentId <= 0 || !VALID_STATUSES.has(status)) {
          res.status(400).json({
            error: 'Invalid student ID or status. Allowed statuses: present, absent.',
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

      const participantRows = await db
        .select({ studentId: sessionParticipants.studentId })
        .from(sessionParticipants)
        .where(eq(sessionParticipants.sessionId, id));
      const allowedStudentIds = new Set(participantRows.map((p) => p.studentId));

      for (const sid of deduped.keys()) {
        if (!allowedStudentIds.has(sid)) {
          res.status(400).json({
            error: `Student ID ${sid} is not assigned to this session and cannot be marked.`,
          });
          return;
        }
      }

      const result = await db.transaction(async (tx) => {
        const prevRecords = await tx
          .select()
          .from(attendanceRecords)
          .where(eq(attendanceRecords.sessionId, id));
        const prevByStudent = new Map(prevRecords.map((r) => [r.studentId, r]));

        const newlyAbsentStudentIds: number[] = [];

        for (const rec of deduped.values()) {
          const prev = prevByStudent.get(rec.studentId);

          await tx
            .insert(attendanceRecords)
            .values({
              sessionId: id,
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
          const changed =
            !prev || prevStatus !== rec.status || (prevRemark || '') !== (rec.remark || '');

          if (changed) {
            await tx.insert(attendanceAuditLogs).values({
              sessionId: id,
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

        await tx
          .update(attendanceSessions)
          .set({ updatedAt: new Date() })
          .where(eq(attendanceSessions.id, id));

        return { newlyAbsentStudentIds };
      });

      if (result.newlyAbsentStudentIds.length > 0) {
        const students = await db
          .select()
          .from(studentProfiles)
          .where(inArray(studentProfiles.id, result.newlyAbsentStudentIds));
        const timeRange = session.startTime
          ? ` (${session.startTime}${session.endTime ? ` - ${session.endTime}` : ''})`
          : '';
        for (const student of students) {
          if (student.userId) {
            await createNotification({
              userId: student.userId,
              type: 'marked_absent',
              title: 'Marked Absent',
              message: `You were marked absent for "${session.title}" on ${session.sessionDate}${timeRange}.`,
              relatedEntityType: 'attendance',
              relatedEntityId: session.id,
            });
          }
        }
      }

      res.json({
        sessionId: id,
        savedCount: deduped.size,
      });
    } catch (error: any) {
      console.error('Failed to save session attendance:', error);
      res.status(500).json({ error: 'Failed to save session attendance.' });
    }
  }
);

export default router;
