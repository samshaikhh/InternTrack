import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Edit3,
  Hash,
  Layers,
  Mail,
  Phone,
  Power,
  ShieldCheck,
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

interface StudentProfilePageProps {
  studentId: number;
  onNavigate: (path: string) => void;
}

export const StudentProfilePage: React.FC<StudentProfilePageProps> = ({
  studentId,
  onNavigate,
}) => {
  const { user } = useAuth();
  const isMentor = user?.role === 'mentor';

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [editOpen, setEditOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    studentCode: '',
    batch: '',
    startDate: '',
    contactNumber: '',
  });

  const loadProfile = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await apiRequest(`/api/students/${studentId}`);
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Failed to load student profile.');
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const openEdit = () => {
    if (!data?.student) return;
    const s = data.student;
    setForm({
      fullName: s.fullName || '',
      email: s.email || '',
      studentCode: s.studentCode || '',
      batch: s.batch || '',
      startDate: s.startDate || '',
      contactNumber: s.contactNumber || '',
    });
    setFormError(null);
    setEditOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      await apiRequest(`/api/students/${studentId}`, {
        method: 'PATCH',
        body: JSON.stringify(form),
      });
      setEditOpen(false);
      setSuccessMsg('Student profile updated.');
      await loadProfile();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to update student profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async () => {
    if (!data?.student) return;
    try {
      await apiRequest(`/api/students/${studentId}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !data.student.isActive }),
      });
      setSuccessMsg(
        `Student account is now ${!data.student.isActive ? 'active' : 'inactive'}.`
      );
      await loadProfile();
    } catch (err: any) {
      setError(err?.message || 'Failed to update account status.');
    }
  };

  if (loading) {
    return (
      <Card>
        <TableSkeleton rows={6} />
      </Card>
    );
  }

  if (error || !data?.student) {
    return (
      <div className="space-y-4">
        <Button variant="outline" size="sm" onClick={() => onNavigate('/students')}>
          <ArrowLeft className="w-4 h-4" />
          Back to Students
        </Button>
        <AlertBanner type="error" message={error || 'Student not found.'} />
      </div>
    );
  }

  const { student, attendanceSummary, recentAttendance, submissions } = data;
  const regDate = student.createdAt
    ? new Date(student.createdAt).toISOString().slice(0, 10)
    : student.startDate;

  return (
    <div className="space-y-6">
      {successMsg && (
        <AlertBanner
          type="success"
          message={successMsg}
          onDismiss={() => setSuccessMsg(null)}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="outline" size="sm" onClick={() => onNavigate('/students')}>
          <ArrowLeft className="w-4 h-4" />
          Back to Students
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          {isMentor && (
            <>
              <Button variant="outline" size="sm" onClick={openEdit}>
                <Edit3 className="w-3.5 h-3.5" />
                Edit Profile
              </Button>
              <Button variant="outline" size="sm" onClick={handleToggleActive}>
                <Power className="w-3.5 h-3.5" />
                {student.isActive ? 'Deactivate' : 'Activate'}
              </Button>
            </>
          )}
          <Button
            variant="primary"
            size="sm"
            onClick={() => onNavigate(`/attendance/history?studentId=${student.id}`)}
          >
            Full Attendance Calendar
          </Button>
        </div>
      </div>

      {/* Profile Header Card */}
      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="w-full">
            <div className="flex items-center gap-3">
              <h2 className="text-xl font-semibold text-slate-900">
                {student.fullName}
              </h2>
              <StatusTag status={student.isActive ? 'active' : 'inactive'} />
            </div>
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs text-slate-600">
              <div className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-slate-400" />
                <span>{student.email}</span>
              </div>
              <div className="flex items-center gap-2 font-mono-num">
                <Hash className="w-3.5 h-3.5 text-slate-400" />
                <span>{student.studentCode}</span>
              </div>
              <div className="flex items-center gap-2">
                <Layers className="w-3.5 h-3.5 text-slate-400" />
                <span>{student.batch || 'No batch assigned'}</span>
              </div>
              <div className="flex items-center gap-2 font-mono-num">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <span>Registered {regDate} · Start {student.startDate}</span>
              </div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
                <span>
                  {student.userId
                    ? 'Google account linked'
                    : 'Pending first Google sign-in'}
                </span>
              </div>
              {student.contactNumber && (
                <div className="flex items-center gap-2 font-mono-num">
                  <Phone className="w-3.5 h-3.5 text-slate-400" />
                  <span>{student.contactNumber}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="mt-6 pt-6 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div>
            <p className="text-xs text-slate-500">Attendance Rate</p>
            <p className="text-xl font-semibold text-indigo-700 font-mono-num mt-1">
              {attendanceSummary.attendancePercentage}%
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Eligible Sessions</p>
            <p className="text-xl font-semibold text-slate-900 font-mono-num mt-1">
              {attendanceSummary.eligibleSessions}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Present</p>
            <p className="text-xl font-semibold text-emerald-700 font-mono-num mt-1">
              {attendanceSummary.presentCount}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Absent</p>
            <p className="text-xl font-semibold text-red-700 font-mono-num mt-1">
              {attendanceSummary.absentCount}
            </p>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">Recent Attendance</h3>
          </div>
          {recentAttendance.length === 0 ? (
            <EmptyState
              title="No attendance records"
              description="No sessions have been recorded for this student yet."
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {recentAttendance.map((r: any) => (
                <div
                  key={r.id}
                  className="px-5 py-3 flex items-center justify-between gap-4"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900">
                      {r.sessionTitle}
                    </p>
                    <p className="text-xs text-slate-500 font-mono-num">
                      {r.sessionDate}
                      {r.remark ? ` · ${r.remark}` : ''}
                    </p>
                  </div>
                  <StatusTag status={r.status} />
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">
              Assignment Submissions
            </h3>
          </div>
          {submissions.length === 0 ? (
            <EmptyState
              title="No submissions yet"
              description="This student has not submitted any assignments yet."
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {submissions.map((sub: any) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => onNavigate(`/assignments/${sub.assignmentId}`)}
                  className="w-full text-left px-5 py-3 flex items-center justify-between gap-4 hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">
                      {sub.assignmentTitle}
                    </p>
                    <p className="text-xs text-slate-500 font-mono-num">
                      Submitted {new Date(sub.submittedAt).toLocaleDateString()}
                    </p>
                  </div>
                  <StatusTag status={sub.status} />
                </button>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Edit Student Modal */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit Student Profile"
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          {formError && <AlertBanner type="error" message={formError} />}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Full Name *
            </label>
            <input
              type="text"
              required
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Email Address *
              </label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Student ID *
              </label>
              <input
                type="text"
                required
                value={form.studentCode}
                onChange={(e) => setForm({ ...form, studentCode: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Internship Batch
              </label>
              <input
                type="text"
                value={form.batch}
                onChange={(e) => setForm({ ...form, batch: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Start Date *
              </label>
              <input
                type="date"
                required
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Contact Number
            </label>
            <input
              type="text"
              value={form.contactNumber}
              onChange={(e) => setForm({ ...form, contactNumber: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>
          <div className="flex items-center justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save Changes'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
