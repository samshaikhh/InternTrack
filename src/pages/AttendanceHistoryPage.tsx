import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, CalendarDays } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import {
  AlertBanner,
  Card,
  EmptyState,
  StatusTag,
  TableSkeleton,
} from '../components/ui.tsx';

interface AttendanceHistoryPageProps {
  initialStudentId?: number | null;
}

export const AttendanceHistoryPage: React.FC<AttendanceHistoryPageProps> = ({
  initialStudentId,
}) => {
  const { user } = useAuth();
  const isMentor = user?.role === 'mentor';

  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(
    initialStudentId || null
  );
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });

  const loadHistory = useCallback(async (studentId: number | null) => {
    try {
      setLoading(true);
      setError(null);
      const query = studentId ? `?studentId=${studentId}` : '';
      const res = await apiRequest(`/api/attendance/history${query}`);
      setData(res);
      if (res.student?.id && !studentId) {
        setSelectedStudentId(res.student.id);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load attendance history.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHistory(selectedStudentId);
  }, [selectedStudentId, loadHistory]);

  const shiftMonth = (delta: number) => {
    const [year, month] = calendarMonth.split('-').map(Number);
    const d = new Date(year, month - 1 + delta, 1);
    setCalendarMonth(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    );
  };

  const recordsByDate = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const r of data?.records || []) {
      const list = map.get(r.sessionDate) || [];
      list.push(r);
      map.set(r.sessionDate, list);
    }
    return map;
  }, [data]);

  const calendarCells = useMemo(() => {
    const [year, month] = calendarMonth.split('-').map(Number);
    const firstDay = new Date(year, month - 1, 1);
    const daysInMonth = new Date(year, month, 0).getDate();
    const startWeekday = firstDay.getDay();

    const cells: Array<{
      dateStr: string | null;
      dayNum: number | null;
      records: any[];
    }> = [];

    for (let i = 0; i < startWeekday; i++) {
      cells.push({ dateStr: null, dayNum: null, records: [] });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${calendarMonth}-${String(day).padStart(2, '0')}`;
      cells.push({
        dateStr,
        dayNum: day,
        records: recordsByDate.get(dateStr) || [],
      });
    }
    return cells;
  }, [calendarMonth, recordsByDate]);

  const monthLabel = useMemo(() => {
    const [year, month] = calendarMonth.split('-').map(Number);
    return new Date(year, month - 1, 1).toLocaleDateString(undefined, {
      month: 'long',
      year: 'numeric',
    });
  }, [calendarMonth]);

  if (loading) {
    return (
      <Card>
        <TableSkeleton rows={6} />
      </Card>
    );
  }

  if (error) {
    return <AlertBanner type="error" message={error} />;
  }

  const summary = data?.summary || {};
  const records = data?.records || [];
  const studentsList = data?.studentsList || [];

  return (
    <div className="space-y-6">
      {/* Mentor student selector */}
      {isMentor && (
        <Card className="p-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Select Student Attendance History
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Inspect date-wise sessions and monthly calendar view
            </p>
          </div>
          <select
            value={selectedStudentId || ''}
            onChange={(e) => setSelectedStudentId(Number(e.target.value))}
            className="min-w-[260px] px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
          >
            {studentsList.length === 0 ? (
              <option value="">No students registered</option>
            ) : (
              studentsList.map((s: any) => (
                <option key={s.id} value={s.id}>
                  {s.fullName} ({s.studentCode})
                </option>
              ))
            )}
          </select>
        </Card>
      )}

      {!data?.student ? (
        <Card>
          <EmptyState
            icon={<CalendarDays className="w-5 h-5" />}
            title="No student record selected"
            description={
              isMentor
                ? 'Register internship students to inspect their individual attendance history.'
                : 'Your account is not yet linked to a student profile.'
            }
          />
        </Card>
      ) : (
        <>
          {/* Summary KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <Card className="p-4">
              <p className="text-xs text-slate-500">Total Sessions</p>
              <p className="text-2xl font-semibold text-slate-900 font-mono-num mt-1">
                {summary.totalSessions ?? 0}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-slate-500">Present Days</p>
              <p className="text-2xl font-semibold text-emerald-700 font-mono-num mt-1">
                {summary.presentCount ?? 0}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-slate-500">Absent Days</p>
              <p className="text-2xl font-semibold text-red-700 font-mono-num mt-1">
                {summary.absentCount ?? 0}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-slate-500">Attendance %</p>
              <p className="text-2xl font-semibold text-indigo-700 font-mono-num mt-1">
                {summary.attendancePercentage ?? 0}%
              </p>
            </Card>
          </div>

          {/* Attendance Calendar */}
          <Card className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Attendance Calendar · {monthLabel}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {data.student.fullName} · {data.student.studentCode}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600"
                  aria-label="Previous month"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600"
                  aria-label="Next month"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-2 text-center text-xs font-medium text-slate-500 mb-2">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d} className="py-1">
                  {d}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-2">
              {calendarCells.map((cell, idx) => {
                if (!cell.dateStr) {
                  return <div key={`empty-${idx}`} className="h-16 rounded-lg bg-slate-50/50" />;
                }

                const dayRecords = cell.records;
                const hasAbsent = dayRecords.some((r) => r.status === 'absent');
                const hasPresent = dayRecords.some((r) => r.status === 'present');
                const status =
                  dayRecords.length === 0
                    ? null
                    : hasAbsent && hasPresent
                    ? 'mixed'
                    : hasAbsent
                    ? 'absent'
                    : 'present';
                const cellStyles: Record<string, string> = {
                  present: 'bg-emerald-50 border-emerald-200 text-emerald-900',
                  absent: 'bg-red-50 border-red-200 text-red-900',
                  mixed: 'bg-amber-50 border-amber-200 text-amber-900',
                };

                return (
                  <div
                    key={cell.dateStr}
                    className={`h-16 rounded-lg border p-2 flex flex-col justify-between ${
                      status
                        ? cellStyles[status] || 'bg-white border-slate-200'
                        : 'bg-white border-slate-200 text-slate-700'
                    }`}
                    title={
                      dayRecords.length > 0
                        ? dayRecords
                            .map((r) => `${r.sessionTitle}: ${r.status}`)
                            .join(' | ')
                        : cell.dateStr
                    }
                  >
                    <span className="text-xs font-mono-num font-medium">
                      {cell.dayNum}
                    </span>
                    {dayRecords.length > 0 ? (
                      <span className="text-[11px] font-semibold capitalize truncate">
                        {dayRecords.length > 1
                          ? `${dayRecords.length} sessions`
                          : dayRecords[0].status}
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-300">—</span>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>

          {/* Date-wise History Table */}
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                Date-wise Attendance Log
              </h3>
            </div>
            {records.length === 0 ? (
              <EmptyState
                title="No attendance records yet"
                description="Session records will appear here as attendance is logged."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Session</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Remark</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {records.map((r: any) => (
                      <tr key={r.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-mono-num text-xs text-slate-800 whitespace-nowrap">
                          <div>{r.sessionDate}</div>
                          {r.startTime && (
                            <div className="text-slate-500">
                              {r.startTime}
                              {r.endTime ? ` – ${r.endTime}` : ''}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-900">
                          {r.sessionTitle}
                          {r.isExcluded && (
                            <span className="ml-2 text-xs text-slate-400">
                              (Excluded)
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <StatusTag status={r.status} />
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          {r.remark || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
};
