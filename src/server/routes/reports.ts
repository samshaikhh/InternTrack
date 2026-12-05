import { Router, Response } from 'express';
import { db } from '../../db/index.ts';
import {
  attendanceRecords,
  attendanceSessions,
  sessionParticipants,
  studentProfiles,
} from '../../db/schema.ts';
import { desc, eq } from 'drizzle-orm';
import { AuthRequest, requireAuth, requireMentor } from '../../middleware/auth.ts';
import { calculateAttendanceMetrics, getPortalSettings } from '../dbHelpers.ts';
import { computeSessionStatus } from './sessions.ts';

const router = Router();

function isValidDateStr(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function escapeCsvCell(value: unknown): string {
  let str = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsv(headers: string[], rows: Array<Array<unknown>>): string {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return '\uFEFF' + lines.join('\r\n');
}

async function buildReportData(params: {
  type: string;
  startDate?: string;
  endDate?: string;
  month?: string;
  sessionName?: string;
  studentId?: number;
}) {
  const settings = await getPortalSettings();
  const students = await db
    .select()
    .from(studentProfiles)
    .orderBy(studentProfiles.fullName);

  const sessions = await db
    .select()
    .from(attendanceSessions)
    .orderBy(desc(attendanceSessions.sessionDate), desc(attendanceSessions.id));

  const distinctSessionNames = Array.from(new Set(sessions.map((s) => s.title))).sort();

  const allParticipants = await db.select().from(sessionParticipants);
  const participantsBySession = new Map<number, Set<number>>();
  const sessionsByStudent = new Map<number, Set<number>>();

  for (const p of allParticipants) {
    let sSet = participantsBySession.get(p.sessionId);
    if (!sSet) {
      sSet = new Set<number>();
      participantsBySession.set(p.sessionId, sSet);
    }
    sSet.add(p.studentId);

    let stSet = sessionsByStudent.get(p.studentId);
    if (!stSet) {
      stSet = new Set<number>();
      sessionsByStudent.set(p.studentId, stSet);
    }
    stSet.add(p.sessionId);
  }

  const records = await db
    .select({
      recordId: attendanceRecords.id,
      sessionId: attendanceRecords.sessionId,
      studentId: attendanceRecords.studentId,
      status: attendanceRecords.status,
      remark: attendanceRecords.remark,
      sessionDate: attendanceSessions.sessionDate,
      sessionTitle: attendanceSessions.title,
      startTime: attendanceSessions.startTime,
      endTime: attendanceSessions.endTime,
      isExcluded: attendanceSessions.isExcluded,
      studentName: studentProfiles.fullName,
      studentEmail: studentProfiles.email,
      studentCode: studentProfiles.studentCode,
      batch: studentProfiles.batch,
    })
    .from(attendanceRecords)
    .innerJoin(attendanceSessions, eq(attendanceRecords.sessionId, attendanceSessions.id))
    .innerJoin(studentProfiles, eq(attendanceRecords.studentId, studentProfiles.id))
    .orderBy(desc(attendanceSessions.sessionDate), desc(attendanceRecords.id));

  const monthPrefix =
    params.month && /^\d{4}-\d{2}$/.test(params.month)
      ? params.month
      : new Date().toISOString().slice(0, 7);

  const sessionNameFilter = params.sessionName?.trim().toLowerCase() || '';

  const filteredRecords = records.filter((r) => {
    if (sessionNameFilter && r.sessionTitle.toLowerCase() !== sessionNameFilter) {
      return false;
    }
    if (params.type === 'monthly') {
      return r.sessionDate.startsWith(monthPrefix);
    }
    if (params.startDate && r.sessionDate < params.startDate) return false;
    if (params.endDate && r.sessionDate > params.endDate) return false;
    return true;
  });

  if (params.type === 'daily') {
    const bySession = new Map<
      number,
      {
        sessionId: number;
        sessionDate: string;
        title: string;
        startTime: string | null;
        endTime: string | null;
        isExcluded: boolean;
        totalAssigned: number;
        present: number;
        absent: number;
        totalMarked: number;
      }
    >();

    for (const s of sessions) {
      if (params.startDate && s.sessionDate < params.startDate) continue;
      if (params.endDate && s.sessionDate > params.endDate) continue;
      if (sessionNameFilter && s.title.toLowerCase() !== sessionNameFilter) continue;

      bySession.set(s.id, {
        sessionId: s.id,
        sessionDate: s.sessionDate,
        title: s.title,
        startTime: s.startTime,
        endTime: s.endTime,
        isExcluded: s.isExcluded,
        totalAssigned: participantsBySession.get(s.id)?.size ?? 0,
        present: 0,
        absent: 0,
        totalMarked: 0,
      });
    }

    for (const r of filteredRecords) {
      const entry = bySession.get(r.sessionId);
      if (!entry) continue;
      if (r.status === 'present') {
        entry.present += 1;
        entry.totalMarked += 1;
      } else if (r.status === 'absent') {
        entry.absent += 1;
        entry.totalMarked += 1;
      }
    }

    const rows = Array.from(bySession.values()).map((entry) => {
      const eligible = entry.isExcluded ? 0 : entry.present + entry.absent;
      const attendancePercentage =
        eligible > 0 ? Math.round((entry.present / eligible) * 1000) / 10 : 0;
      const sessionStatus = computeSessionStatus({
        sessionDate: entry.sessionDate,
        endTime: entry.endTime,
        markedCount: entry.totalMarked,
      });
      return {
        ...entry,
        attendancePercentage,
        sessionStatus,
        label: `${entry.title.slice(0, 14)} · ${entry.sessionDate.slice(5)}`,
      };
    });

    return { type: 'daily', distinctSessionNames, rows };
  }

  if (params.type === 'student_sessions') {
    const targetStudent =
      (params.studentId && students.find((s) => s.id === params.studentId)) ||
      students[0] ||
      null;

    if (!targetStudent) {
      return {
        type: 'student_sessions',
        distinctSessionNames,
        studentsList: [],
        student: null,
        summary: {
          totalSessions: 0,
          eligibleSessions: 0,
          presentCount: 0,
          absentCount: 0,
          attendancePercentage: 0,
        },
        rows: [],
      };
    }

    const recordBySession = new Map<number, typeof records[0]>();
    for (const r of records) {
      if (r.studentId === targetStudent.id) {
        recordBySession.set(r.sessionId, r);
      }
    }

    const assignedSessionIds = sessionsByStudent.get(targetStudent.id) || new Set<number>();

    const rows = sessions
      .filter((s) => {
        if (!assignedSessionIds.has(s.id) && !recordBySession.has(s.id)) return false;
        if (params.startDate && s.sessionDate < params.startDate) return false;
        if (params.endDate && s.sessionDate > params.endDate) return false;
        if (sessionNameFilter && s.title.toLowerCase() !== sessionNameFilter) return false;
        return true;
      })
      .map((s) => {
        const rec = recordBySession.get(s.id);
        return {
          sessionId: s.id,
          sessionDate: s.sessionDate,
          title: s.title,
          startTime: s.startTime,
          endTime: s.endTime,
          isExcluded: s.isExcluded,
          status: rec ? rec.status : 'unmarked',
          remark: rec?.remark || '—',
        };
      });

    const summary = calculateAttendanceMetrics(
      rows
        .filter((r) => r.status === 'present' || r.status === 'absent')
        .map((r) => ({ status: r.status, isExcluded: r.isExcluded }))
    );

    return {
      type: 'student_sessions',
      distinctSessionNames,
      studentsList: students.map((s) => ({
        id: s.id,
        fullName: s.fullName,
        studentCode: s.studentCode,
      })),
      student: {
        id: targetStudent.id,
        fullName: targetStudent.fullName,
        studentCode: targetStudent.studentCode,
        email: targetStudent.email,
      },
      summary,
      rows,
    };
  }

  if (params.type === 'monthly' || params.type === 'student') {
    const recordsByStudent = new Map<
      number,
      Array<{ status: string; isExcluded: boolean }>
    >();
    for (const r of filteredRecords) {
      const list = recordsByStudent.get(r.studentId) || [];
      list.push({ status: r.status, isExcluded: r.isExcluded });
      recordsByStudent.set(r.studentId, list);
    }

    const rows = students.map((s) => {
      const metrics = calculateAttendanceMetrics(
        recordsByStudent.get(s.id) || []
      );
      return {
        studentId: s.id,
        studentCode: s.studentCode,
        fullName: s.fullName,
        email: s.email,
        batch: s.batch || '—',
        isActive: s.isActive,
        ...metrics,
      };
    });

    return {
      type: params.type,
      month: monthPrefix,
      distinctSessionNames,
      rows,
    };
  }

  // 'absent'
  const absentRecords = filteredRecords.filter(
    (r) => r.status === 'absent' && !r.isExcluded
  );
  const countMap = new Map<number, number>();
  for (const r of records) {
    if (r.status === 'absent' && !r.isExcluded) {
      countMap.set(r.studentId, (countMap.get(r.studentId) || 0) + 1);
    }
  }

  const rows = absentRecords.map((r) => ({
    recordId: r.recordId,
    sessionId: r.sessionId,
    studentId: r.studentId,
    studentCode: r.studentCode,
    studentName: r.studentName,
    studentEmail: r.studentEmail,
    batch: r.batch || '—',
    sessionDate: r.sessionDate,
    sessionTitle: r.sessionTitle,
    startTime: r.startTime,
    endTime: r.endTime,
    remark: r.remark || '—',
    totalAbsences: countMap.get(r.studentId) || 1,
  }));

  return {
    type: 'absent',
    frequentAbsenceThreshold: settings.frequentAbsenceThreshold,
    distinctSessionNames,
    rows,
  };
}

router.get('/attendance', requireAuth, requireMentor, async (req: AuthRequest, res: Response) => {
  try {
    const type = typeof req.query.type === 'string' ? req.query.type : 'daily';
    const startDate = isValidDateStr(req.query.startDate)
      ? req.query.startDate
      : undefined;
    const endDate = isValidDateStr(req.query.endDate) ? req.query.endDate : undefined;
    const month = typeof req.query.month === 'string' ? req.query.month : undefined;
    const sessionName =
      typeof req.query.sessionName === 'string' ? req.query.sessionName : undefined;
    const studentId = req.query.studentId ? Number(req.query.studentId) : undefined;

    const data = await buildReportData({
      type,
      startDate,
      endDate,
      month,
      sessionName,
      studentId: studentId && Number.isInteger(studentId) ? studentId : undefined,
    });
    res.json(data);
  } catch (error: any) {
    console.error('Failed to generate attendance report:', error);
    res.status(500).json({ error: 'Failed to generate attendance report.' });
  }
});

router.get('/export', requireAuth, requireMentor, async (req: AuthRequest, res: Response) => {
  try {
    const type = typeof req.query.type === 'string' ? req.query.type : 'daily';
    const startDate = isValidDateStr(req.query.startDate)
      ? req.query.startDate
      : undefined;
    const endDate = isValidDateStr(req.query.endDate) ? req.query.endDate : undefined;
    const month = typeof req.query.month === 'string' ? req.query.month : undefined;
    const sessionName =
      typeof req.query.sessionName === 'string' ? req.query.sessionName : undefined;
    const studentId = req.query.studentId ? Number(req.query.studentId) : undefined;

    const data = await buildReportData({
      type,
      startDate,
      endDate,
      month,
      sessionName,
      studentId: studentId && Number.isInteger(studentId) ? studentId : undefined,
    });

    let csvContent = '';
    const todayTag = new Date().toISOString().slice(0, 10);
    const filename = `interntrack-${type}-report-${todayTag}.csv`;

    if (data.type === 'daily') {
      csvContent = toCsv(
        [
          'Session Date',
          'Session Name',
          'Time',
          'Assigned',
          'Present',
          'Absent',
          'Attendance %',
          'Status',
          'Excluded',
        ],
        (data.rows as any[]).map((r) => [
          r.sessionDate,
          r.title,
          r.startTime ? `${r.startTime}${r.endTime ? ` - ${r.endTime}` : ''}` : '—',
          r.totalAssigned,
          r.present,
          r.absent,
          `${r.attendancePercentage}%`,
          r.sessionStatus,
          r.isExcluded ? 'Yes' : 'No',
        ])
      );
    } else if (data.type === 'student_sessions') {
      csvContent = toCsv(
        [
          'Student Name',
          'Student ID',
          'Session Date',
          'Session Name',
          'Time',
          'Status',
          'Remarks',
        ],
        (data.rows as any[]).map((r) => [
          (data as any).student?.fullName || '',
          (data as any).student?.studentCode || '',
          r.sessionDate,
          r.title,
          r.startTime ? `${r.startTime}${r.endTime ? ` - ${r.endTime}` : ''}` : '—',
          r.status,
          r.remark,
        ])
      );
    } else if (data.type === 'monthly' || data.type === 'student') {
      csvContent = toCsv(
        [
          'Student ID',
          'Full Name',
          'Email',
          'Batch',
          'Status',
          'Eligible Sessions',
          'Present',
          'Absent',
          'Attendance %',
        ],
        (data.rows as any[]).map((r) => [
          r.studentCode,
          r.fullName,
          r.email,
          r.batch,
          r.isActive ? 'Active' : 'Inactive',
          r.eligibleSessions,
          r.presentCount,
          r.absentCount,
          `${r.attendancePercentage}%`,
        ])
      );
    } else {
      csvContent = toCsv(
        [
          'Student ID',
          'Student Name',
          'Email',
          'Batch',
          'Date of Absence',
          'Session Name',
          'Total Absences',
          'Remarks',
        ],
        (data.rows as any[]).map((r) => [
          r.studentCode,
          r.studentName,
          r.studentEmail,
          r.batch,
          r.sessionDate,
          r.sessionTitle,
          r.totalAbsences,
          r.remark,
        ])
      );
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csvContent);
  } catch (error: any) {
    console.error('Failed to export report CSV:', error);
    res.status(500).json({ error: 'Failed to export CSV report.' });
  }
});

export default router;
