import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  CalendarClock,
  FileText,
  Plus,
  Trash2,
  ArrowRight,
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

interface AssignmentsPageProps {
  onNavigate: (path: string) => void;
  openCreateInitially?: boolean;
}

export const AssignmentsPage: React.FC<AssignmentsPageProps> = ({
  onNavigate,
  openCreateInitially = false,
}) => {
  const { user } = useAuth();
  const isMentor = user?.role === 'mentor';

  const [assignments, setAssignments] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Create Modal state
  const [createOpen, setCreateOpen] = useState(openCreateInitially);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [deadline, setDeadline] = useState(() => {
    const d = new Date(Date.now() + 3 * 86400000);
    return d.toISOString().slice(0, 16);
  });
  const [assignToAll, setAssignToAll] = useState(true);
  const [selectedStudentIds, setSelectedStudentIds] = useState<number[]>([]);
  const [allowResubmission, setAllowResubmission] = useState(true);
  const [referenceFile, setReferenceFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await apiRequest('/api/assignments');
      setAssignments(res.assignments || []);
      if (isMentor) {
        const sRes = await apiRequest('/api/students?status=active');
        setStudents(sRes.students || []);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load assignments.');
    } finally {
      setLoading(false);
    }
  }, [isMentor]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const toggleStudentTarget = (id: number) => {
    setSelectedStudentIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    try {
      const formData = new FormData();
      formData.append('title', title.trim());
      formData.append('description', description.trim());
      formData.append('deadline', new Date(deadline).toISOString());
      formData.append('assignToAll', String(assignToAll));
      formData.append('allowResubmission', String(allowResubmission));
      if (!assignToAll) {
        formData.append('targetStudentIds', JSON.stringify(selectedStudentIds));
      }
      if (referenceFile) {
        formData.append('referenceFile', referenceFile);
      }

      await apiRequest('/api/assignments', {
        method: 'POST',
        body: formData,
      });

      setCreateOpen(false);
      setTitle('');
      setDescription('');
      setReferenceFile(null);
      setSelectedStudentIds([]);
      setAssignToAll(true);
      setSuccessMsg('Assignment created and assigned students notified.');
      await loadData();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to create assignment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: number, itemTitle: string) => {
    try {
      await apiRequest(`/api/assignments/${id}`, { method: 'DELETE' });
      setSuccessMsg(`Deleted assignment "${itemTitle}".`);
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Failed to delete assignment.');
    }
  };

  const filteredAssignments = assignments.filter((a) => {
    if (isMentor || statusFilter === 'all') return true;
    return a.effectiveStatus === statusFilter;
  });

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

      {/* Top Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        {!isMentor ? (
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            {(['all', 'pending', 'submitted', 'late', 'reviewed'] as const).map(
              (tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors ${
                    statusFilter === tab
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab}
                </button>
              )
            )}
          </div>
        ) : (
          <p className="text-sm text-slate-600">
            Create training tasks, attach reference briefs, and track submission progress.
          </p>
        )}

        {isMentor && (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="w-4 h-4" />
            Create Assignment
          </Button>
        )}
      </div>

      {/* Assignments List */}
      {loading ? (
        <Card>
          <TableSkeleton rows={5} />
        </Card>
      ) : filteredAssignments.length === 0 ? (
        <Card>
          <EmptyState
            icon={<BookOpen className="w-5 h-5" />}
            title="No assignments found"
            description={
              isMentor
                ? 'Create your first internship assignment to collect student submissions.'
                : 'No assignments match the selected filter.'
            }
            action={
              isMentor ? (
                <Button onClick={() => setCreateOpen(true)}>
                  <Plus className="w-4 h-4" />
                  Create Assignment
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredAssignments.map((a) => {
            const isPastDue = new Date(a.deadline) < new Date();
            return (
              <Card key={a.id} className="p-5 flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => onNavigate(`/assignments/${a.id}`)}
                      className="text-base font-semibold text-slate-900 hover:text-indigo-700 text-left"
                    >
                      {a.title}
                    </button>
                    {!isMentor && <StatusTag status={a.effectiveStatus} />}
                  </div>

                  <p className="text-sm text-slate-600 mt-2 line-clamp-2 leading-relaxed">
                    {a.description}
                  </p>

                  <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 font-mono-num">
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarClock className="w-3.5 h-3.5 text-slate-400" />
                      Due {new Date(a.deadline).toLocaleString()}
                      {isPastDue && (
                        <span className="text-red-600 font-sans font-medium ml-1">
                          (Past deadline)
                        </span>
                      )}
                    </span>
                    {a.referenceFileName && (
                      <span className="inline-flex items-center gap-1 text-indigo-700 font-sans">
                        <FileText className="w-3.5 h-3.5" />
                        Reference attached
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                  {isMentor ? (
                    <div className="text-xs text-slate-600 font-mono-num">
                      <span className="font-semibold text-slate-900">
                        {a.stats?.submittedCount ?? 0}/{a.stats?.totalAssigned ?? 0}
                      </span>{' '}
                      submitted · {a.stats?.reviewedCount ?? 0} reviewed
                    </div>
                  ) : (
                    <span className="text-xs text-slate-500">
                      {a.allowResubmission
                        ? 'Resubmission enabled'
                        : 'Single submission'}
                    </span>
                  )}

                  <div className="flex items-center gap-2">
                    {isMentor && (
                      <button
                        type="button"
                        onClick={() => handleDelete(a.id, a.title)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                        title="Delete assignment"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onNavigate(`/assignments/${a.id}`)}
                    >
                      {isMentor ? 'Manage' : 'Open'}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create Assignment Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Assignment"
        description="Supported reference formats: PDF, DOCX, PPTX, ZIP, JPG, PNG (up to 15 MB)."
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {formError && <AlertBanner type="error" message={formError} />}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Assignment Title *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. REST API Design Exercise"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Instructions / Description *
            </label>
            <textarea
              required
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe deliverables, formatting guidelines, and submission expectations..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Submission Deadline *
              </label>
              <input
                type="datetime-local"
                required
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-num focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Reference Document (optional)
              </label>
              <input
                type="file"
                accept=".pdf,.docx,.pptx,.zip,.jpg,.jpeg,.png"
                onChange={(e) => setReferenceFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-medium file:bg-slate-100 file:text-slate-700 hover:file:bg-slate-200"
              />
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={allowResubmission}
                onChange={(e) => setAllowResubmission(e.target.checked)}
                className="rounded border-slate-300 text-indigo-700"
              />
              <span>Allow students to resubmit after turning in</span>
            </label>

            <div className="pt-2 border-t border-slate-100">
              <label className="block text-xs font-medium text-slate-700 mb-2">
                Assign To
              </label>
              <div className="flex items-center gap-4 text-xs">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    checked={assignToAll}
                    onChange={() => setAssignToAll(true)}
                  />
                  <span>All Active Students ({students.length})</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    checked={!assignToAll}
                    onChange={() => setAssignToAll(false)}
                  />
                  <span>Selected Students</span>
                </label>
              </div>

              {!assignToAll && (
                <div className="mt-3 max-h-40 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                  {students.length === 0 ? (
                    <div className="p-3 text-xs text-slate-500">
                      No active students available.
                    </div>
                  ) : (
                    students.map((s) => (
                      <label
                        key={s.id}
                        className="flex items-center gap-2.5 px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={selectedStudentIds.includes(s.id)}
                          onChange={() => toggleStudentTarget(s.id)}
                        />
                        <span className="font-medium text-slate-900">
                          {s.fullName}
                        </span>
                        <span className="text-slate-500 font-mono-num">
                          ({s.studentCode})
                        </span>
                      </label>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Creating...' : 'Create Assignment'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
