import React, { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  CalendarClock,
  Clock,
  Plus,
  Search,
  Users,
  ArrowRight,
  CheckSquare,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import {
  AlertBanner,
  Button,
  Card,
  EmptyState,
  Modal,
  StatusTag,
  TableSkeleton,
} from '../components/ui.tsx';

interface SessionsPageProps {
  onNavigate: (path: string) => void;
  openCreateInitially?: boolean;
}

const SESSION_SUGGESTIONS = [
  'Morning Yoga Session',
  'Regular Internship Session',
  'AI/ML Training Session',
  'Communication Skills Session',
  'Special Workshop',
];

export const SessionsPage: React.FC<SessionsPageProps> = ({
  onNavigate,
  openCreateInitially = false,
}) => {
  const [sessions, setSessions] = useState<any[]>([]);
  const [distinctNames, setDistinctNames] = useState<string[]>([]);
  const [summary, setSummary] = useState({
    totalSessions: 0,
    upcomingCount: 0,
    completedCount: 0,
    sessionsToday: 0,
  });

  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [sessionNameFilter, setSessionNameFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'upcoming' | 'completed'>('all');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Create session modal state
  const [createOpen, setCreateOpen] = useState(openCreateInitially);
  const [students, setStudents] = useState<any[]>([]);
  const [studentsLoaded, setStudentsLoaded] = useState(false);
  const [studentSearch, setStudentSearch] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [form, setForm] = useState({
    title: '',
    sessionDate: new Date().toISOString().slice(0, 10),
    startTime: '',
    endTime: '',
    description: '',
    assignToAll: true,
    isExcluded: false,
    studentIds: [] as number[],
  });

  const loadSessions = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const params = new URLSearchParams();
      if (search.trim()) params.set('q', search.trim());
      if (dateFilter) params.set('date', dateFilter);
      if (sessionNameFilter) params.set('sessionName', sessionNameFilter);
      if (statusFilter !== 'all') params.set('status', statusFilter);

      const res = await apiRequest(`/api/sessions?${params.toString()}`);
      setSessions(res.sessions || []);
      setDistinctNames(res.distinctSessionNames || []);
      if (res.summary) setSummary(res.summary);
    } catch (err: any) {
      setError(err?.message || 'Failed to load sessions.');
    } finally {
      setLoading(false);
    }
  }, [search, dateFilter, sessionNameFilter, statusFilter]);

  useEffect(() => {
    const t = setTimeout(() => {
      loadSessions();
    }, 150);
    return () => clearTimeout(t);
  }, [loadSessions]);

  const ensureStudentsLoaded = useCallback(async () => {
    if (studentsLoaded) return;
    try {
      const res = await apiRequest('/api/students?status=active');
      setStudents(res.students || []);
      setStudentsLoaded(true);
    } catch {
      // Ignore silent preload error; surfaced on submit if empty
    }
  }, [studentsLoaded]);

  useEffect(() => {
    if (createOpen) {
      ensureStudentsLoaded();
    }
  }, [createOpen, ensureStudentsLoaded]);

  const openCreateModal = () => {
    setForm({
      title: '',
      sessionDate: new Date().toISOString().slice(0, 10),
      startTime: '',
      endTime: '',
      description: '',
      assignToAll: true,
      isExcluded: false,
      studentIds: [],
    });
    setStudentSearch('');
    setFormError(null);
    setCreateOpen(true);
  };

  const toggleStudentSelection = (studentId: number) => {
    setForm((prev) => {
      const exists = prev.studentIds.includes(studentId);
      return {
        ...prev,
        studentIds: exists
          ? prev.studentIds.filter((id) => id !== studentId)
          : [...prev.studentIds, studentId],
      };
    });
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!form.title.trim()) {
      setFormError('Session name is required.');
      return;
    }
    if (!form.sessionDate) {
      setFormError('Session date is required.');
      return;
    }
    if (form.startTime && form.endTime && form.endTime < form.startTime) {
      setFormError('End time cannot be earlier than start time.');
      return;
    }
    if (!form.assignToAll && form.studentIds.length === 0) {
      setFormError('Select at least one student or choose All Active Students.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest('/api/sessions', {
        method: 'POST',
        body: JSON.stringify({
          title: form.title.trim(),
          sessionDate: form.sessionDate,
          startTime: form.startTime || null,
          endTime: form.endTime || null,
          description: form.description.trim() || null,
          assignToAll: form.assignToAll,
          isExcluded: form.isExcluded,
          studentIds: form.assignToAll ? [] : form.studentIds,
        }),
      });
      setCreateOpen(false);
      setSuccessMsg(`Created session "${res.session.title}" for ${res.session.sessionDate}.`);
      await loadSessions();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to create session.');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredModalStudents = students.filter((s) => {
    if (!studentSearch.trim()) return true;
    const q = studentSearch.trim().toLowerCase();
    return `${s.fullName} ${s.studentCode} ${s.email} ${s.batch || ''}`
      .toLowerCase()
      .includes(q);
  });

  const formatTimeRange = (start?: string | null, end?: string | null) => {
    if (!start && !end) return 'Flexible / No fixed time';
    if (start && end) return `${start} – ${end}`;
    return start || end || '';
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

      {/* Top Action & Stats */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 flex-1 min-w-[280px]">
          <Card className="px-4 py-3">
            <p className="text-xs text-slate-500">Total Sessions</p>
            <p className="text-xl font-semibold text-slate-900 font-mono-num mt-0.5">
              {summary.totalSessions}
            </p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-xs text-slate-500">Sessions Today</p>
            <p className="text-xl font-semibold text-indigo-700 font-mono-num mt-0.5">
              {summary.sessionsToday}
            </p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-xs text-slate-500">Upcoming</p>
            <p className="text-xl font-semibold text-slate-900 font-mono-num mt-0.5">
              {summary.upcomingCount}
            </p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-xs text-slate-500">Completed</p>
            <p className="text-xl font-semibold text-emerald-700 font-mono-num mt-0.5">
              {summary.completedCount}
            </p>
          </Card>
        </div>

        <Button variant="primary" onClick={openCreateModal}>
          <Plus className="w-4 h-4" />
          Create Session
        </Button>
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
          <div className="lg:col-span-4 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by session name or description..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <div className="lg:col-span-3 flex items-center gap-1.5">
            <div className="relative flex-1">
              <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                aria-label="Filter by session date"
                className="w-full pl-9 pr-2 py-2 text-sm border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter('')}
                className="p-2 text-slate-400 hover:text-slate-700 border border-slate-200 rounded-lg"
                title="Clear date filter"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="lg:col-span-3">
            <select
              value={sessionNameFilter}
              onChange={(e) => setSessionNameFilter(e.target.value)}
              aria-label="Filter by session type or name"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
            >
              <option value="">All session types</option>
              {distinctNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2 flex items-center gap-1 p-1 bg-slate-100 rounded-lg justify-between">
            {(['all', 'upcoming', 'completed'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`flex-1 px-2 py-1.5 text-xs font-medium rounded-md capitalize transition-colors ${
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
      </Card>

      {/* Sessions Table */}
      <Card className="overflow-hidden">
        {loading ? (
          <TableSkeleton rows={6} />
        ) : sessions.length === 0 ? (
          <EmptyState
            icon={<CalendarClock className="w-5 h-5" />}
            title="No sessions found"
            description="Create training, yoga, workshop, or regular internship sessions to manage attendance independently."
            action={
              <Button onClick={openCreateModal}>
                <Plus className="w-4 h-4" />
                Create First Session
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Session Name</th>
                  <th className="py-3 px-4">Date &amp; Time</th>
                  <th className="py-3 px-4 text-right">Assigned</th>
                  <th className="py-3 px-4 text-right">Present</th>
                  <th className="py-3 px-4 text-right">Absent</th>
                  <th className="py-3 px-4 text-right">Attendance %</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {sessions.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-4 max-w-[260px]">
                      <button
                        type="button"
                        onClick={() => onNavigate(`/sessions/${s.id}`)}
                        className="font-medium text-slate-900 hover:text-indigo-700 text-left block truncate"
                      >
                        {s.title}
                      </button>
                      <p className="text-xs text-slate-500 truncate mt-0.5">
                        {s.notes || (s.assignToAll ? 'All active students' : 'Selected students')}
                        {s.isExcluded ? ' · Excluded from %' : ''}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="font-mono-num text-xs font-medium text-slate-800">
                        {s.sessionDate}
                      </div>
                      <div className="font-mono-num text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                        <Clock className="w-3 h-3 text-slate-400" />
                        {formatTimeRange(s.startTime, s.endTime)}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-num text-slate-700">
                      {s.totalAssigned}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-num text-emerald-700 font-medium">
                      {s.presentCount}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-num text-red-700 font-medium">
                      {s.absentCount}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-num font-semibold text-slate-900">
                      {s.markedCount > 0 ? `${s.attendancePercentage}%` : '—'}
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusTag status={s.sessionStatus} />
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => onNavigate(`/attendance/mark?sessionId=${s.id}`)}
                        >
                          Mark
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => onNavigate(`/sessions/${s.id}`)}
                        >
                          Details
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Create Session Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create New Session"
        description="Schedule a training, workshop, or daily session and assign students."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleCreateSession} className="space-y-4">
          {formError && <AlertBanner type="error" message={formError} />}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Session Name *
            </label>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g. Morning Yoga Session or AI/ML Training Session"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {SESSION_SUGGESTIONS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setForm({ ...form, title: preset })}
                  className="px-2.5 py-1 text-[11px] font-medium text-slate-600 bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 rounded-md transition-colors"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Session Date *
              </label>
              <input
                type="date"
                required
                value={form.sessionDate}
                onChange={(e) => setForm({ ...form, sessionDate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Start Time (optional)
              </label>
              <input
                type="time"
                value={form.startTime}
                onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                End Time (optional)
              </label>
              <input
                type="time"
                value={form.endTime}
                onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Description (optional)
            </label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Topics covered, meeting instructions, or room location..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          {/* Student Selection */}
          <div className="pt-2 border-t border-slate-100">
            <label className="block text-xs font-medium text-slate-700 mb-2">
              Student Selection
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setForm({ ...form, assignToAll: true })}
                className={`p-3 rounded-lg border text-left transition-colors ${
                  form.assignToAll
                    ? 'border-indigo-600 bg-indigo-50/60'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <Users className="w-4 h-4 text-indigo-700" />
                  All Active Students
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Assigns all {students.length} active interns automatically
                </p>
              </button>

              <button
                type="button"
                onClick={() => setForm({ ...form, assignToAll: false })}
                className={`p-3 rounded-lg border text-left transition-colors ${
                  !form.assignToAll
                    ? 'border-indigo-600 bg-indigo-50/60'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <CheckSquare className="w-4 h-4 text-indigo-700" />
                  Selected Students
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Pick specific students ({form.studentIds.length} selected)
                </p>
              </button>
            </div>

            {!form.assignToAll && (
              <div className="mt-3 border border-slate-200 rounded-lg overflow-hidden">
                <div className="p-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="relative flex-1 min-w-[180px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={studentSearch}
                      onChange={(e) => setStudentSearch(e.target.value)}
                      placeholder="Filter students..."
                      className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    />
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          studentIds: students.map((s) => s.id),
                        }))
                      }
                      className="text-indigo-700 hover:text-indigo-800 font-medium"
                    >
                      Select All
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, studentIds: [] }))}
                      className="text-slate-600 hover:text-slate-900"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
                  {filteredModalStudents.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-500">
                      No active students match your search.
                    </div>
                  ) : (
                    filteredModalStudents.map((s) => {
                      const checked = form.studentIds.includes(s.id);
                      return (
                        <label
                          key={s.id}
                          className="flex items-center justify-between gap-3 px-3 py-2 hover:bg-slate-50 cursor-pointer text-xs"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleStudentSelection(s.id)}
                              className="rounded border-slate-300 text-indigo-700 focus:ring-indigo-600"
                            />
                            <div className="min-w-0">
                              <span className="font-medium text-slate-900 block truncate">
                                {s.fullName}
                              </span>
                              <span className="text-[11px] text-slate-500 truncate block">
                                {s.email}
                              </span>
                            </div>
                          </div>
                          <span className="font-mono-num text-[11px] text-slate-500 shrink-0">
                            {s.studentCode}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={form.isExcluded}
              onChange={(e) => setForm({ ...form, isExcluded: e.target.checked })}
              className="rounded border-slate-300 text-indigo-700 focus:ring-indigo-600"
            />
            <span>Exclude this session from overall attendance percentage calculation</span>
          </label>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Creating...' : 'Create Session'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
