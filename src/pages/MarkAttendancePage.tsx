import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, CheckCircle2, Clock, Plus, Save, Search } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import {
  AlertBanner,
  Button,
  Card,
  EmptyState,
  TableSkeleton,
} from '../components/ui.tsx';

interface MarkAttendancePageProps {
  onNavigate: (path: string) => void;
  initialSessionId?: number | null;
}

interface RosterEntry {
  studentId: number;
  fullName: string;
  email: string;
  studentCode: string;
  batch: string | null;
  isActive: boolean;
  recordId: number | null;
  status: 'present' | 'absent';
  remark: string;
}

export const MarkAttendancePage: React.FC<MarkAttendancePageProps> = ({
  onNavigate,
  initialSessionId = null,
}) => {
  const [sessionDate, setSessionDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(
    initialSessionId
  );
  const [sessionsForDate, setSessionsForDate] = useState<any[]>([]);
  const [sessionTitle, setSessionTitle] = useState('Daily Training Session');
  const [sessionTimeLabel, setSessionTimeLabel] = useState<string | null>(null);
  const [isExcluded, setIsExcluded] = useState(false);
  const [hasSavedSession, setHasSavedSession] = useState(false);
  const [roster, setRoster] = useState<RosterEntry[]>([]);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadSession = useCallback(
    async (opts: { date?: string; sessionId?: number | null }) => {
      try {
        setLoading(true);
        setError(null);
        setSuccessMsg(null);
        const query = opts.sessionId
          ? `sessionId=${opts.sessionId}`
          : `date=${opts.date || sessionDate}`;
        const res = await apiRequest(`/api/attendance/session?${query}`);
        setSessionDate(res.sessionDate || opts.date || sessionDate);
        setSessionsForDate(res.sessionsForDate || []);
        setSelectedSessionId(res.session?.id ?? null);
        setSessionTitle(res.session?.title || 'Daily Training Session');
        setSessionTimeLabel(
          res.session?.startTime
            ? `${res.session.startTime}${res.session.endTime ? ` – ${res.session.endTime}` : ''}`
            : null
        );
        setIsExcluded(Boolean(res.session?.isExcluded));
        setHasSavedSession(Boolean(res.hasSavedSession));
        setRoster(res.roster || []);
      } catch (err: any) {
        setError(err?.message || 'Failed to load attendance session.');
      } finally {
        setLoading(false);
      }
    },
    [sessionDate]
  );

  useEffect(() => {
    if (initialSessionId) {
      loadSession({ sessionId: initialSessionId });
    } else {
      loadSession({ date: sessionDate });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSessionId]);

  const handleDateChange = (newDate: string) => {
    setSessionDate(newDate);
    setSelectedSessionId(null);
    loadSession({ date: newDate });
  };

  const handleSessionChange = (newSessionId: number) => {
    setSelectedSessionId(newSessionId);
    loadSession({ sessionId: newSessionId });
  };

  const updateStudentStatus = (
    studentId: number,
    status: 'present' | 'absent'
  ) => {
    setRoster((prev) =>
      prev.map((item) => (item.studentId === studentId ? { ...item, status } : item))
    );
  };

  const updateStudentRemark = (studentId: number, remark: string) => {
    setRoster((prev) =>
      prev.map((item) => (item.studentId === studentId ? { ...item, remark } : item))
    );
  };

  const markAllPresent = () => {
    setRoster((prev) => prev.map((item) => ({ ...item, status: 'present' })));
  };

  const handleSave = async () => {
    if (roster.length === 0) return;
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await apiRequest('/api/attendance/session', {
        method: 'POST',
        body: JSON.stringify({
          sessionId: selectedSessionId,
          sessionDate,
          title: sessionTitle,
          isExcluded,
          records: roster.map((r) => ({
            studentId: r.studentId,
            status: r.status,
            remark: r.remark,
          })),
        }),
      });
      setHasSavedSession(true);
      if (res.session?.id && !selectedSessionId) {
        setSelectedSessionId(res.session.id);
        await loadSession({ sessionId: res.session.id });
      }
      setSuccessMsg(
        `Attendance saved for "${res.session?.title || sessionTitle}" (${res.savedCount} students recorded).`
      );
    } catch (err: any) {
      setError(err?.message || 'Failed to save attendance.');
    } finally {
      setSaving(false);
    }
  };

  const filteredRoster = roster.filter((r) => {
    if (statusFilter !== 'all' && r.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const hay = `${r.fullName} ${r.email} ${r.studentCode} ${r.batch || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const counts = {
    present: roster.filter((r) => r.status === 'present').length,
    absent: roster.filter((r) => r.status === 'absent').length,
  };

  return (
    <div className="space-y-5">
      {successMsg && (
        <AlertBanner
          type="success"
          message={successMsg}
          onDismiss={() => setSuccessMsg(null)}
        />
      )}
      {error && (
        <AlertBanner
          type="error"
          message={error}
          onDismiss={() => setError(null)}
        />
      )}

      {/* Session Settings Card */}
      <Card className="p-5">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Session Date
            </label>
            <div className="relative">
              <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="date"
                value={sessionDate}
                onChange={(e) => handleDateChange(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
          </div>

          {sessionsForDate.length > 0 ? (
            <div className="md:col-span-5">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Session on {sessionDate} ({sessionsForDate.length})
              </label>
              <select
                value={selectedSessionId ?? ''}
                onChange={(e) => handleSessionChange(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
              >
                {sessionsForDate.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                    {s.startTime ? ` (${s.startTime}${s.endTime ? `–${s.endTime}` : ''})` : ''}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="md:col-span-5">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                New Session Name
              </label>
              <input
                type="text"
                value={sessionTitle}
                onChange={(e) => setSessionTitle(e.target.value)}
                placeholder="e.g. Regular Internship Session"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
          )}

          <div className="md:col-span-4 flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={isExcluded}
                onChange={(e) => setIsExcluded(e.target.checked)}
                className="rounded border-slate-300 text-indigo-700 focus:ring-indigo-600"
              />
              <span>Exclude from %</span>
            </label>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onNavigate('/sessions?create=1')}
            >
              <Plus className="w-3.5 h-3.5" />
              New Session
            </Button>
          </div>
        </div>

        <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center gap-4 font-mono-num">
            <span className="text-slate-500 font-sans">
              Session:{' '}
              <strong className="text-slate-900">{sessionTitle}</strong>
            </span>
            {sessionTimeLabel && (
              <span className="text-slate-600 inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                {sessionTimeLabel}
              </span>
            )}
            <span className="text-slate-500">
              Assigned: <strong className="text-slate-900">{roster.length}</strong>
            </span>
            <span className="text-emerald-700 font-medium">
              Present: {counts.present}
            </span>
            <span className="text-red-700 font-medium">
              Absent: {counts.absent}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {selectedSessionId && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onNavigate(`/sessions/${selectedSessionId}`)}
              >
                Session Details
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={markAllPresent}
              disabled={roster.length === 0}
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              Mark All Present
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={handleSave}
              disabled={saving || roster.length === 0}
            >
              <Save className="w-3.5 h-3.5" />
              {saving
                ? 'Saving...'
                : hasSavedSession
                ? 'Update Attendance'
                : 'Save Attendance'}
            </Button>
          </div>
        </div>
      </Card>

      {/* Search & Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter assigned students by name, email, or ID..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          {(['all', 'present', 'absent'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors ${
                statusFilter === st
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Attendance Table */}
      <Card className="overflow-hidden">
        {loading ? (
          <TableSkeleton rows={6} />
        ) : roster.length === 0 ? (
          <EmptyState
            title="No assigned students in this session"
            description="Assign active students to this session or register students first before recording attendance."
            action={
              <Button onClick={() => onNavigate('/sessions')}>
                Manage Sessions
              </Button>
            }
          />
        ) : filteredRoster.length === 0 ? (
          <EmptyState
            title="No matching students"
            description="Adjust your search query or status filter to view students."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Student Name</th>
                  <th className="py-3 px-4">Student ID</th>
                  <th className="py-3 px-4">Attendance Status</th>
                  <th className="py-3 px-4">Optional Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredRoster.map((student) => (
                  <tr key={student.studentId} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-medium text-slate-900">
                      {student.fullName}
                    </td>
                    <td className="py-3 px-4 font-mono-num text-xs text-slate-600">
                      {student.studentCode}
                    </td>
                    <td className="py-3 px-4">
                      <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                        <button
                          type="button"
                          onClick={() =>
                            updateStudentStatus(student.studentId, 'present')
                          }
                          className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                            student.status === 'present'
                              ? 'bg-emerald-600 text-white shadow-xs'
                              : 'text-slate-600 hover:text-emerald-700'
                          }`}
                        >
                          Present
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateStudentStatus(student.studentId, 'absent')
                          }
                          className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                            student.status === 'absent'
                              ? 'bg-red-600 text-white shadow-xs'
                              : 'text-slate-600 hover:text-red-700'
                          }`}
                        >
                          Absent
                        </button>
                      </div>
                    </td>
                    <td className="py-3 px-4 min-w-[200px]">
                      <input
                        type="text"
                        value={student.remark ?? ''}
                        onChange={(e) =>
                          updateStudentRemark(student.studentId, e.target.value)
                        }
                        placeholder={
                          student.status === 'absent'
                            ? 'Reason for absence...'
                            : 'Optional remark...'
                        }
                        className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
};
