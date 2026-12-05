import React, { useCallback, useEffect, useState } from 'react';
import {
  Search,
  UserPlus,
  Edit3,
  Power,
  Eye,
  Users,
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

interface StudentsPageProps {
  onNavigate: (path: string) => void;
}

interface StudentForm {
  fullName: string;
  email: string;
  studentCode: string;
  batch: string;
  startDate: string;
  contactNumber: string;
}

const emptyForm: StudentForm = {
  fullName: '',
  email: '',
  studentCode: '',
  batch: '',
  startDate: new Date().toISOString().slice(0, 10),
  contactNumber: '',
};

export const StudentsPage: React.FC<StudentsPageProps> = ({ onNavigate }) => {
  const [students, setStudents] = useState<any[]>([]);
  const [batches, setBatches] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [batchFilter, setBatchFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<any>(null);
  const [form, setForm] = useState<StudentForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fetchStudents = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const params = new URLSearchParams();
      if (search.trim()) params.set('q', search.trim());
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (batchFilter) params.set('batch', batchFilter);
      const data = await apiRequest(`/api/students?${params.toString()}`);
      setStudents(data.students || []);
      setBatches(data.batches || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load students.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, batchFilter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchStudents();
    }, 180);
    return () => clearTimeout(timer);
  }, [fetchStudents]);

  const openAddModal = () => {
    setEditingStudent(null);
    setForm(emptyForm);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (student: any) => {
    setEditingStudent(student);
    setForm({
      fullName: student.fullName || '',
      email: student.email || '',
      studentCode: student.studentCode || '',
      batch: student.batch || '',
      startDate: student.startDate || new Date().toISOString().slice(0, 10),
      contactNumber: student.contactNumber || '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      if (editingStudent) {
        await apiRequest(`/api/students/${editingStudent.id}`, {
          method: 'PATCH',
          body: JSON.stringify(form),
        });
        setSuccessMsg(`Updated ${form.fullName}.`);
      } else {
        await apiRequest('/api/students', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        setSuccessMsg(`Registered ${form.fullName} to the internship roster.`);
      }
      setModalOpen(false);
      await fetchStudents();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save student.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (student: any) => {
    try {
      await apiRequest(`/api/students/${student.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !student.isActive }),
      });
      setSuccessMsg(
        `${student.fullName} is now ${!student.isActive ? 'active' : 'inactive'}.`
      );
      await fetchStudents();
    } catch (err: any) {
      setError(err?.message || 'Failed to update student status.');
    }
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

      {/* Toolbar */}
      <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, email, or student ID..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['all', 'active', 'inactive'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors capitalize ${
                  statusFilter === tab
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          {batches.length > 0 && (
            <select
              value={batchFilter}
              onChange={(e) => setBatchFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            >
              <option value="">All Batches</option>
              {batches.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          )}
        </div>

        <Button onClick={openAddModal}>
          <UserPlus className="w-4 h-4" />
          Add Student
        </Button>
      </Card>

      {/* Table */}
      <Card className="overflow-hidden">
        {loading ? (
          <TableSkeleton rows={6} />
        ) : students.length === 0 ? (
          <EmptyState
            icon={<Users className="w-5 h-5" />}
            title="No internship students found"
            description="Students who sign in with Google appear here automatically, or you can add a student manually."
            action={
              <Button onClick={openAddModal}>
                <UserPlus className="w-4 h-4" />
                Add First Student
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Student</th>
                  <th className="py-3 px-4">Student ID</th>
                  <th className="py-3 px-4">Batch</th>
                  <th className="py-3 px-4">Registered</th>
                  <th className="py-3 px-4">Start Date</th>
                  <th className="py-3 px-4 text-right">Attendance</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {students.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => onNavigate(`/students/${s.id}`)}
                        className="font-medium text-slate-900 hover:text-indigo-700 text-left block"
                      >
                        {s.fullName}
                      </button>
                      <span className="text-xs text-slate-500">{s.email}</span>
                    </td>
                    <td className="py-3 px-4 font-mono-num text-xs text-slate-700">
                      {s.studentCode}
                    </td>
                    <td className="py-3 px-4 text-slate-600 text-xs">
                      {s.batch || '—'}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-mono-num text-xs text-slate-700">
                        {s.createdAt
                          ? new Date(s.createdAt).toISOString().slice(0, 10)
                          : s.startDate}
                      </div>
                      <span className="text-[11px] text-slate-500">
                        {s.userId ? 'Google linked' : 'Pending login'}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono-num text-xs text-slate-600">
                      {s.startDate}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num">
                      <span className="font-medium text-slate-900">
                        {s.attendance?.attendancePercentage ?? 0}%
                      </span>
                      <span className="text-xs text-slate-400 ml-1.5">
                        ({s.attendance?.presentCount ?? 0}P / {s.attendance?.absentCount ?? 0}A)
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <StatusTag status={s.isActive ? 'active' : 'inactive'} />
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onNavigate(`/students/${s.id}`)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-700 hover:bg-indigo-50"
                          title="View profile"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(s)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                          title="Edit student"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleActive(s)}
                          className={`p-1.5 rounded-lg ${
                            s.isActive
                              ? 'text-slate-500 hover:text-red-700 hover:bg-red-50'
                              : 'text-slate-500 hover:text-emerald-700 hover:bg-emerald-50'
                          }`}
                          title={s.isActive ? 'Deactivate student' : 'Activate student'}
                        >
                          <Power className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Add / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingStudent ? 'Edit Student Details' : 'Add Internship Student'}
        description="Registered students automatically link when they sign in with their Google email."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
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
              placeholder="e.g. Aarav Patel"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Google Email Address *
              </label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="student@gmail.com"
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
                placeholder="INT-2026-001"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600 font-mono-num"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Internship Batch (optional)
              </label>
              <input
                type="text"
                value={form.batch}
                onChange={(e) => setForm({ ...form, batch: e.target.value })}
                placeholder="e.g. Cohort Dec 2026"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Internship Start Date *
              </label>
              <input
                type="date"
                required
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600 font-mono-num"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Contact Number (optional)
            </label>
            <input
              type="text"
              value={form.contactNumber}
              onChange={(e) => setForm({ ...form, contactNumber: e.target.value })}
              placeholder="+1 555-0142"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving
                ? 'Saving...'
                : editingStudent
                ? 'Save Changes'
                : 'Add Student'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
