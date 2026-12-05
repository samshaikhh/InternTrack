import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  History,
  Save,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import {
  AlertBanner,
  Button,
  Card,
  EmptyState,
  Modal,
  StatusTag,
  TableSkeleton,
} from '../components/ui.tsx';

interface SessionDetailsPageProps {
  sessionId: number;
  onNavigate: (path: string) => void;
}

interface RosterRow {
  studentId: number;
  fullName: string;
  email: string;
  studentCode: string;
  batch: string | null;
  isActive: boolean;
  recordId: number | null;
  status: 'present' | 'absent' | 'unmarked';
  isMarked?: boolean;
  remark: string;
}

export const SessionDetailsPage: React.FC<SessionDetailsPageProps> = ({
  sessionId,
  onNavigate,
}) => {
  const { user } = useAuth();
  const isMentor = user?.role === 'mentor';

  const [session, setSession] = useState<any>(null);
  const [stats, setStats] = useState<any>(null);
  const [roster, setRoster] = useState<RosterRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'present' | 'absent'>('all');

  const [loading, setLoading] = useState(true);
  const [savingAttendance, setSavingAttendance] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Edit Modal
  const [editOpen, setEditOpen] = useState(false);
  const [allStudents, setAllStudents] = useState<any[]>([]);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    title: '',
    sessionDate: '',
    startTime: '',
    endTime: '',
    description: '',
    isExcluded: false,
    assignToAll: true,
    studentIds: [] as number[],
  });

  // Delete Modal
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadDetails = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await apiRequest(`/api/sessions/${sessionId}`);
      setSession(res.session);
      setStats(res.stats);
      setRoster(
        (res.roster || []).map((r: any) => ({
          ...r,
          status: r.status === 'absent' ? 'absent' : r.status === 'unmarked' ? 'unmarked' : 'present',
          remark: r.remark ?? '',
        }))
      );
      setAuditLogs(res.auditLogs || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load session details.');
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    loadDetails();
  }, [loadDetails]);

  const updateStudentStatus = (studentId: number, status: 'present' | 'absent') => {
    setRoster((prev) =>
      prev.map((row) => (row.studentId === studentId ? { ...row, status } : row))
    );
  };

  const updateStudentRemark = (studentId: number, remark: string) => {
    setRoster((prev) =>
      prev.map((row) => (row.studentId === studentId ? { ...row, remark } : row))
    );
  };

  const markAllPresent = () => {
    setRoster((prev) => prev.map((row) => ({ ...row, status: 'present' })));
  };

  const handleSaveAttendance = async () => {
    if (roster.length === 0) return;
    setSavingAttendance(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await apiRequest(`/api/sessions/${sessionId}/attendance`, {
        method: 'POST',
        body: JSON.stringify({
          records: roster.map((r) => ({
            studentId: r.studentId,
            status: r.status === 'absent' ? 'absent' : 'present',
            remark: r.remark,
          })),
        }),
      });
      setSuccessMsg(`Attendance saved for ${res.savedCount} assigned students.`);
      await loadDetails();
    } catch (err: any) {
      setError(err?.message || 'Failed to save attendance.');
    } finally {
      setSavingAttendance(false);
    }
  };

  const openEditModal = async () => {
    if (!session) return;
    setEditError(null);
    setEditForm({
      title: session.title || '',
      sessionDate: session.sessionDate || '',
      startTime: session.startTime || '',
      endTime: session.endTime || '',
      description: session.notes || '',
      isExcluded: Boolean(session.isExcluded),
      assignToAll: Boolean(session.assignToAll),
      studentIds: roster.map((r) => r.studentId),
    });
    setEditOpen(true);
    if (allStudents.length === 0) {
      try {
        const res = await apiRequest('/api/students');
        setAllStudents(res.students || []);
      } catch {
        // Ignore silent fetch error
      }
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditError(null);
    if (!editForm.title.trim()) {
      setEditError('Session name is required.');
      return;
    }
    if (editForm.startTime && editForm.endTime && editForm.endTime < editForm.startTime) {
      setEditError('End time cannot be earlier than start time.');
      return;
    }
    if (!editForm.assignToAll && editForm.studentIds.length === 0) {
      setEditError('Select at least one student.');
      return;
    }

    setSavingEdit(true);
    try {
      await apiRequest(`/api/sessions/${sessionId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editForm.title.trim(),
          sessionDate: editForm.sessionDate,
          startTime: editForm.startTime || null,
          endTime: editForm.endTime || null,
          description: editForm.description.trim() || null,
          isExcluded: editForm.isExcluded,
          assignToAll: editForm.assignToAll,
          studentIds: editForm.assignToAll ? undefined : editForm.studentIds,
        }),
      });
      setEditOpen(false);
      setSuccessMsg('Session details updated.');
      await loadDetails();
    } catch (err: any) {
      setEditError(err?.message || 'Failed to update session.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteSession = async () => {
    setDeleting(true);
    try {
      await apiRequest(`/api/sessions/${sessionId}`, { method: 'DELETE' });
      onNavigate('/sessions');
    } catch (err: any) {
      setError(err?.message || 'Failed to delete session.');
      setDeleteOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  if (loading) {
    return (
      <Card>
        <TableSkeleton rows={6} />
      </Card>
    );
  }

  if (error && !session) {
    return (
      <div className="space-y-4">
        <Button variant="outline" size="sm" onClick={() => onNavigate('/sessions')}>
          <ArrowLeft className="w-4 h-4" />
          Back to Sessions
        </Button>
        <AlertBanner type="error" message={error} />
      </div>
    );
  }

  const filteredRoster = roster.filter((r) => {
    if (statusFilter !== 'all' && r.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      if (!`${r.fullName} ${r.email} ${r.studentCode}`.toLowerCase().includes(q)) {
        return false;
      }
    }
    return true;
  });

  const livePresent = roster.filter((r) => r.status === 'present').length;
  const liveAbsent = roster.filter((r) => r.status === 'absent').length;
  const liveTotal = livePresent + liveAbsent;
  const livePct =
    liveTotal > 0 ? Math.round((livePresent / liveTotal) * 1000) / 10 : 0;

  return (
    <div className="space-y-6">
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

      {/* Top Navigation & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          variant="outline"
          size="sm"
          onClick={() => onNavigate(isMentor ? '/sessions' : '/dashboard')}
        >
          <ArrowLeft className="w-4 h-4" />
          {isMentor ? 'Back to Sessions' : 'Back to Dashboard'}
        </Button>

        {isMentor && (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={openEditModal}>
              <Edit3 className="w-3.5 h-3.5" />
              Edit Session
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDeleteOpen(true)}
              className="text-red-600 hover:text-red-700 hover:bg-red-50 border-red-200"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Session
            </Button>
          </div>
        )}
      </div>

      {/* Session Metadata Header */}
      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-xl font-semibold text-slate-900">
                {session.title}
              </h2>
              <StatusTag status={stats?.sessionStatus || 'upcoming'} />
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 font-mono-num">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                {session.sessionDate}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                {session.startTime
                  ? `${session.startTime}${session.endTime ? ` – ${session.endTime}` : ''}`
                  : 'No fixed time'}
              </span>
              <span className="inline-flex items-center gap-1.5 font-sans">
                <Users className="w-3.5 h-3.5 text-slate-400" />
                {session.assignToAll ? 'All Active Students' : 'Selected Students'}
              </span>
              {session.isExcluded && (
                <span className="font-sans text-slate-500">
                  Excluded from attendance %
                </span>
              )}
            </div>
            {session.notes && (
              <p className="text-sm text-slate-600 pt-1 max-w-3xl">
                {session.notes}
              </p>
            )}
          </div>
        </div>

        {/* 4-Metric Strip */}
        <div className="mt-6 pt-5 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div>
            <p className="text-xs text-slate-500">Total Assigned Students</p>
            <p className="text-2xl font-semibold text-slate-900 font-mono-num mt-1">
              {stats?.totalAssigned ?? 0}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Present Students</p>
            <p className="text-2xl font-semibold text-emerald-700 font-mono-num mt-1">
              {isMentor && stats?.markedCount === 0 ? livePresent : stats?.presentCount ?? 0}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Absent Students</p>
            <p className="text-2xl font-semibold text-red-700 font-mono-num mt-1">
              {isMentor && stats?.markedCount === 0 ? liveAbsent : stats?.absentCount ?? 0}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Attendance Percentage</p>
            <p className="text-2xl font-semibold text-indigo-700 font-mono-num mt-1">
              {isMentor && stats?.markedCount === 0
                ? `${livePct}%`
                : `${stats?.attendancePercentage ?? 0}%`}
            </p>
          </div>
        </div>
      </Card>

      {/* Attendance Marking / Roster Table */}
      <Card className="overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Session Attendance Roster
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {isMentor
                ? `Only the ${roster.length} assigned student(s) can be marked for this session.`
                : 'Your attendance status for this session.'}
            </p>
          </div>

          {isMentor && (
            <div className="flex flex-wrap items-center gap-2">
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
                onClick={handleSaveAttendance}
                disabled={savingAttendance || roster.length === 0}
              >
                <Save className="w-3.5 h-3.5" />
                {savingAttendance
                  ? 'Saving...'
                  : stats?.markedCount > 0
                  ? 'Update Attendance'
                  : 'Save Attendance'}
              </Button>
            </div>
          )}
        </div>

        {isMentor && roster.length > 0 && (
          <div className="px-5 py-3 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search assigned students..."
                className="w-full pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              {(['all', 'present', 'absent'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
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
        )}

        {roster.length === 0 ? (
          <EmptyState
            title="No students assigned to this session"
            description="Edit this session to assign students before marking attendance."
          />
        ) : filteredRoster.length === 0 ? (
          <EmptyState
            title="No matching students"
            description="Adjust your search query or status filter."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Student Name</th>
                  <th className="py-3 px-4">Student ID</th>
                  <th className="py-3 px-4">Email</th>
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
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {student.email}
                    </td>
                    <td className="py-3 px-4">
                      {isMentor ? (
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
                      ) : (
                        <StatusTag status={student.status} />
                      )}
                    </td>
                    <td className="py-3 px-4 min-w-[200px]">
                      {isMentor ? (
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
                      ) : (
                        <span className="text-xs text-slate-600">
                          {student.remark || '—'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Audit Logs */}
      {isMentor && (
        <Card className="overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
            <History className="w-4 h-4 text-slate-500" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Attendance Audit History
              </h3>
              <p className="text-xs text-slate-500">
                Tracked changes to attendance statuses and remarks for this session
              </p>
            </div>
          </div>
          {auditLogs.length === 0 ? (
            <div className="px-5 py-6 text-xs text-slate-500">
              No attendance changes logged for this session yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {auditLogs.slice(0, 25).map((log) => (
                <div
                  key={log.id}
                  className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <span className="font-medium text-slate-900">
                      {log.studentName}
                    </span>{' '}
                    <span className="font-mono-num text-slate-500">
                      ({log.studentCode})
                    </span>{' '}
                    <span className="text-slate-600">
                      {log.previousStatus
                        ? `changed from ${log.previousStatus} to ${log.newStatus}`
                        : `marked ${log.newStatus}`}
                    </span>
                    {log.newRemark && (
                      <span className="text-slate-500"> · Remark: {log.newRemark}</span>
                    )}
                  </div>
                  <div className="text-slate-400 font-mono-num whitespace-nowrap">
                    {log.changedByName} · {new Date(log.createdAt).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* Edit Session Modal */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit Session"
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          {editError && <AlertBanner type="error" message={editError} />}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Session Name *
            </label>
            <input
              type="text"
              required
              value={editForm.title}
              onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Date *
              </label>
              <input
                type="date"
                required
                value={editForm.sessionDate}
                onChange={(e) =>
                  setEditForm({ ...editForm, sessionDate: e.target.value })
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Start Time
              </label>
              <input
                type="time"
                value={editForm.startTime}
                onChange={(e) =>
                  setEditForm({ ...editForm, startTime: e.target.value })
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                End Time
              </label>
              <input
                type="time"
                value={editForm.endTime}
                onChange={(e) =>
                  setEditForm({ ...editForm, endTime: e.target.value })
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Description
            </label>
            <textarea
              rows={2}
              value={editForm.description}
              onChange={(e) =>
                setEditForm({ ...editForm, description: e.target.value })
              }
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-2">
              Assigned Students
            </label>
            <div className="flex items-center gap-3 mb-2 text-xs">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  checked={editForm.assignToAll}
                  onChange={() => setEditForm({ ...editForm, assignToAll: true })}
                />
                <span>All Active Students</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  checked={!editForm.assignToAll}
                  onChange={() => setEditForm({ ...editForm, assignToAll: false })}
                />
                <span>Selected Students ({editForm.studentIds.length})</span>
              </label>
            </div>

            {!editForm.assignToAll && (
              <div className="max-h-44 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                {allStudents.map((s) => {
                  const checked = editForm.studentIds.includes(s.id);
                  return (
                    <label
                      key={s.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer"
                    >
                      <span className="flex items-center gap-2 truncate">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setEditForm((prev) => ({
                              ...prev,
                              studentIds: checked
                                ? prev.studentIds.filter((id) => id !== s.id)
                                : [...prev.studentIds, s.id],
                            }))
                          }
                        />
                        <span className="font-medium text-slate-900">{s.fullName}</span>
                      </span>
                      <span className="font-mono-num text-slate-500">
                        {s.studentCode}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={editForm.isExcluded}
              onChange={(e) =>
                setEditForm({ ...editForm, isExcluded: e.target.checked })
              }
            />
            <span>Exclude session from attendance percentage</span>
          </label>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={savingEdit}>
              {savingEdit ? 'Saving...' : 'Save Changes'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete Session"
        description="This action permanently deletes this session and all associated attendance records."
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-700">
            Are you sure you want to delete{' '}
            <strong className="text-slate-900">{session.title}</strong> ({session.sessionDate})?
          </p>
          <div className="flex items-center justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={handleDeleteSession}
              disabled={deleting}
            >
              {deleting ? 'Deleting...' : 'Delete Session'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
