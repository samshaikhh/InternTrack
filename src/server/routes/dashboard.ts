import { Router, Response } from 'express';
import { db } from '../../db/index.ts';
import {
  assignments,
  assignmentSubmissions,
  assignmentTargets,
  attendanceRecords,
  attendanceSessions,
  sessionParticipants,
  studentProfiles,
} from '../../db/schema.ts';
import { desc, eq } from 'drizzle-orm';
import { AuthRequest, requireAuth, requireMentor } from '../../middleware/auth.ts';
import {
  backfillMissingStudentProfiles,
  calculateAttendanceMetrics,
  getPortalSettings,
} from '../dbHelpers.ts';
import { computeSessionStatus } from './sessions.ts';

const router = Router();

router.get('/mentor', requireAuth, requireMentor, async (req: AuthRequest, res: Response) => {
  try {
    await backfillMissingStudentProfiles();

    const settings = await getPortalSettings();
    const todayStr = new Date().toISOString().slice(0, 10);

    const allStudents = await db.select().from(studentProfiles);
    const activeStudents = allStudents.filter((s) => s.isActive);

    const allSessions = await db
      .select()
      .from(attendanceSessions)
      .orderBy(desc(attendanceSessions.sessionDate), desc(attendanceSessions.id));

    const allParticipants = await db.select().from(sessionParticipants);
    const participantsCountBySession = new Map<number, number>();
    for (const p of allParticipants) {
      participantsCountBySession.set(
        p.sessionId,
        (participantsCountBySession.get(p.sessionId) || 0) + 1
      );
    }

    const allRecords = await db
      .select({
        id: attendanceRecords.id,
        sessionId: attendanceRecords.sessionId,
        studentId: attendanceRecords.studentId,
        status: attendanceRecords.status,
        remark: attendanceRecords.remark,
        sessionDate: attendanceSessions.sessionDate,
        sessionTitle: attendanceSessions.title,
        isExcluded: attendanceSessions.isExcluded,
        studentName: studentProfiles.fullName,
        studentEmail: studentProfiles.email,
        studentCode: studentProfiles.studentCode,
      })
      .from(attendanceRecords)
      .innerJoin(attendanceSessions, eq(attendanceRecords.sessionId, attendanceSessions.id))
      .innerJoin(studentProfiles, eq(attendanceRecords.studentId, studentProfiles.id))
      .orderBy(desc(attendanceSessions.sessionDate), desc(attendanceRecords.id));

    const recordsBySession = new Map<number, typeof allRecords>();
    for (const r of allRecords) {
      const list = recordsBySession.get(r.sessionId) || [];
      list.push(r);
      recordsBySession.set(r.sessionId, list);
    }

    const enrichedSessions = allSessions.map((s) => {
      const recs = recordsBySession.get(s.id) || [];
      const presentCount = recs.filter((r) => r.status === 'present').length;
      const absentCount = recs.filter((r) => r.status === 'absent').length;
      const markedCount = presentCount + absentCount;
      const totalAssigned = participantsCountBySession.get(s.id) ?? 0;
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
        isExcluded: s.isExcluded,
        totalAssigned,
        presentCount,
        absentCount,
        markedCount,
        attendancePercentage,
        sessionStatus,
      };
    });

    const todaySessions = enrichedSessions.filter((s) => s.sessionDate === todayStr);
    const todayRecords = allRecords.filter((r) => r.sessionDate === todayStr);
    const presentToday = todayRecords.filter((r) => r.status === 'present').length;
    const absentToday = todayRecords.filter((r) => r.status === 'absent').length;
    const todayAssignedTotal = todaySessions.reduce((acc, s) => acc + s.totalAssigned, 0);

    const upcomingSessions = enrichedSessions
      .filter((s) => s.sessionStatus === 'upcoming')
      .sort((a, b) => a.sessionDate.localeCompare(b.sessionDate))
      .slice(0, 5);

    const recentlyCompletedSessions = enrichedSessions
      .filter((s) => s.sessionStatus === 'completed')
      .slice(0, 5);

    const overallMetrics = calculateAttendanceMetrics(
      allRecords.map((r) => ({ status: r.status, isExcluded: r.isExcluded }))
    );

    const absentCounts = new Map<number, number>();
    for (const r of allRecords) {
      if (r.status === 'absent' && !r.isExcluded) {
        absentCounts.set(r.studentId, (absentCounts.get(r.studentId) || 0) + 1);
      }
    }
    const recentlyAbsent = allRecords
      .filter((r) => r.status === 'absent' && !r.isExcluded)
      .slice(0, 6)
      .map((r) => ({
        recordId: r.id,
        sessionId: r.sessionId,
        sessionTitle: r.sessionTitle,
        studentId: r.studentId,
        studentName: r.studentName,
        studentEmail: r.studentEmail,
        studentCode: r.studentCode,
        sessionDate: r.sessionDate,
        remark: r.remark,
        totalAbsences: absentCounts.get(r.studentId) || 1,
        isFrequentAbsentee:
          (absentCounts.get(r.studentId) || 0) >= settings.frequentAbsenceThreshold,
      }));

    const allAssignments = await db
      .select()
      .from(assignments)
      .orderBy(desc(assignments.createdAt));
    const allTargets = await db.select().from(assignmentTargets);
    const allSubmissions = await db
      .select({
        id: assignmentSubmissions.id,
        assignmentId: assignmentSubmissions.assignmentId,
        assignmentTitle: assignments.title,
        studentId: assignmentSubmissions.studentId,
        studentName: studentProfiles.fullName,
        studentCode: studentProfiles.studentCode,
        status: assignmentSubmissions.status,
        submissionType: assignmentSubmissions.submissionType,
        fileName: assignmentSubmissions.fileName,
        submittedAt: assignmentSubmissions.submittedAt,
      })
      .from(assignmentSubmissions)
      .innerJoin(assignments, eq(assignmentSubmissions.assignmentId, assignments.id))
      .innerJoin(studentProfiles, eq(assignmentSubmissions.studentId, studentProfiles.id))
      .orderBy(desc(assignmentSubmissions.submittedAt));

    const targetsByAssign = new Map<number, number[]>();
    for (const t of allTargets) {
      const arr = targetsByAssign.get(t.assignmentId) || [];
      arr.push(t.studentId);
      targetsByAssign.set(t.assignmentId, arr);
    }
    const subsCountByAssign = new Map<number, number>();
    for (const s of allSubmissions) {
      subsCountByAssign.set(
        s.assignmentId,
        (subsCountByAssign.get(s.assignmentId) || 0) + 1
      );
    }

    let pendingSubmissions = 0;
    for (const a of allAssignments) {
      const assignedTotal = a.assignToAll
        ? activeStudents.length
        : (targetsByAssign.get(a.id) || []).length;
      const submitted = subsCountByAssign.get(a.id) || 0;
      pendingSubmissions += Math.max(0, assignedTotal - submitted);
    }

    const recentSessions = enrichedSessions
      .filter((s) => !s.isExcluded)
      .slice(0, 14)
      .reverse();

    const chartData = recentSessions.map((s) => ({
      date: `${s.title.slice(0, 12)} · ${s.sessionDate.slice(5)}`,
      fullDate: `${s.title} (${s.sessionDate})`,
      present: s.presentCount,
      absent: s.absentCount,
    }));

    res.json({
      kpis: {
        totalStudents: allStudents.length,
        activeStudents: activeStudents.length,
        presentToday,
        absentToday,
        todayMarked: todayRecords.length,
        overallAttendancePct: overallMetrics.attendancePercentage,
        pendingSubmissions,
        totalAssignments: allAssignments.length,
        totalSessions: allSessions.length,
        sessionsToday: todaySessions.length,
        totalAttendanceRecords: allRecords.length,
      },
      todayOverview: {
        sessionDate: todayStr,
        hasSession: todaySessions.length > 0,
        sessionsCount: todaySessions.length,
        title:
          todaySessions.length === 1
            ? todaySessions[0].title
            : todaySessions.length > 1
            ? `${todaySessions.length} sessions scheduled`
            : settings.sessionDefaultTitle,
        present: presentToday,
        absent: absentToday,
        assignedTotal: todayAssignedTotal || activeStudents.length,
        unmarked: Math.max(
          0,
          (todayAssignedTotal || activeStudents.length) - todayRecords.length
        ),
      },
      upcomingSessions,
      recentlyCompletedSessions,
      recentlyAbsent,
      recentSubmissions: allSubmissions.slice(0, 6),
      chartData,
      frequentAbsenceThreshold: settings.frequentAbsenceThreshold,
    });
  } catch (error: any) {
    console.error('Failed to load mentor dashboard:', error);
    res.status(500).json({ error: 'Failed to load mentor dashboard.' });
  }
});

router.get('/student', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    if (!req.studentProfile) {
      res.json({
        linked: false,
        user: req.dbUser,
        summary: {
          totalSessions: 0,
          eligibleSessions: 0,
          presentCount: 0,
          absentCount: 0,
          attendancePercentage: 0,
        },
        recentAttendance: [],
        upcomingSessions: [],
        assignments: [],
        upcomingDeadlines: [],
      });
      return;
    }

    const sid = req.studentProfile.id;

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
      .innerJoin(attendanceSessions, eq(attendanceRecords.sessionId, attendanceSessions.id))
      .where(eq(attendanceRecords.studentId, sid))
      .orderBy(desc(attendanceSessions.sessionDate), desc(attendanceRecords.id));

    const summary = calculateAttendanceMetrics(records);

    const assignedSessions = await db
      .select({
        id: attendanceSessions.id,
        title: attendanceSessions.title,
        sessionDate: attendanceSessions.sessionDate,
        startTime: attendanceSessions.startTime,
        endTime: attendanceSessions.endTime,
        notes: attendanceSessions.notes,
      })
      .from(sessionParticipants)
      .innerJoin(
        attendanceSessions,
        eq(sessionParticipants.sessionId, attendanceSessions.id)
      )
      .where(eq(sessionParticipants.studentId, sid));

    const recordedSessionIds = new Set(records.map((r) => r.sessionId));
    const todayStr = new Date().toISOString().slice(0, 10);
    const upcomingSessions = assignedSessions
      .filter((s) => !recordedSessionIds.has(s.id) && s.sessionDate >= todayStr)
      .sort((a, b) => a.sessionDate.localeCompare(b.sessionDate))
      .slice(0, 5);

    const allAssignments = await db
      .select()
      .from(assignments)
      .orderBy(assignments.deadline);
    const targets = await db
      .select()
      .from(assignmentTargets)
      .where(eq(assignmentTargets.studentId, sid));
    const targetedIds = new Set(targets.map((t) => t.assignmentId));

    const mySubmissions = await db
      .select()
      .from(assignmentSubmissions)
      .where(eq(assignmentSubmissions.studentId, sid));
    const subByAssignment = new Map(mySubmissions.map((s) => [s.assignmentId, s]));

    const myAssignments = allAssignments
      .filter((a) => a.assignToAll || targetedIds.has(a.id))
      .map((a) => {
        const sub = subByAssignment.get(a.id) || null;
        return {
          id: a.id,
          title: a.title,
          description: a.description,
          deadline: a.deadline,
          allowResubmission: a.allowResubmission,
          effectiveStatus: sub ? sub.status : 'pending',
          submission: sub,
        };
      });

    const pendingAssignments = myAssignments.filter(
      (a) => a.effectiveStatus === 'pending'
    );
    const submittedAssignments = myAssignments.filter(
      (a) => a.effectiveStatus !== 'pending'
    );
    const now = new Date();
    const upcomingDeadlines = pendingAssignments
      .filter((a) => new Date(a.deadline) >= now)
      .slice(0, 5);

    res.json({
      linked: true,
      studentProfile: req.studentProfile,
      summary,
      recentAttendance: records.slice(0, 8),
      upcomingSessions,
      assignmentCounts: {
        available: myAssignments.length,
        pending: pendingAssignments.length,
        submitted: submittedAssignments.length,
      },
      assignments: myAssignments.slice(0, 6),
      upcomingDeadlines,
    });
  } catch (error: any) {
    console.error('Failed to load student dashboard:', error);
    res.status(500).json({ error: 'Failed to load student dashboard.' });
  }
});

export default router;
