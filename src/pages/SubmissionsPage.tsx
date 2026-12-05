import React, { useCallback, useEffect, useState } from 'react';
import {
  Download,
  ExternalLink,
  Inbox,
  MessageSquare,
  Search,
} from 'lucide-react';
import { apiRequest, downloadAuthenticatedFile } from '../lib/api.ts';
import {
  AlertBanner,
  Button,
  Card,
  EmptyState,
  Modal,
  StatusTag,
  TableSkeleton,
} from '../components/ui.tsx';

interface SubmissionsPageProps {
  onNavigate: (path: string) => void;
}

export const SubmissionsPage: React.FC<SubmissionsPageProps> = ({
  onNavigate,
}) => {
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');

  const [reviewing, setReviewing] = useState<any>(null);
  const [feedback, setFeedback] = useState('');
  const [saving, setSaving] = useState(false);

  const loadSubmissions = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (search.trim()) params.set('q', search.trim());
      const res = await apiRequest(
        `/api/assignments/submissions/all?${params.toString()}`
      );
      setSubmissions(res.submissions || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load submissions.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadSubmissions();
    }, 180);
    return () => clearTimeout(timer);
  }, [loadSubmissions]);

  const handleDownload = async (id: number, fileName: string) => {
    try {
      await downloadAuthenticatedFile(
        `/api/files/submission/${id}`,
        fileName || 'submission'
      );
    } catch (err: any) {
      setError(err?.message || 'Failed to download file.');
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewing) return;
    setSaving(true);
    try {
      await apiRequest(`/api/assignments/submissions/${reviewing.id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ mentorFeedback: feedback }),
      });
      setSuccessMsg(`Reviewed submission from ${reviewing.studentName}.`);
      setReviewing(null);
      await loadSubmissions();
    } catch (err: any) {
      setError(err?.message || 'Failed to save feedback.');
    } finally {
      setSaving(false);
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

      <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by student, assignment, or file..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(['all', 'submitted', 'late', 'reviewed'] as const).map((tab) => (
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
          ))}
        </div>
      </Card>

      <Card className="overflow-hidden">
        {loading ? (
          <TableSkeleton rows={6} />
        ) : submissions.length === 0 ? (
          <EmptyState
            icon={<Inbox className="w-5 h-5" />}
            title="No submissions match your filter"
            description="Student assignment uploads and links will appear here once submitted."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Student</th>
                  <th className="py-3 px-4">Assignment</th>
                  <th className="py-3 px-4">Deliverable</th>
                  <th className="py-3 px-4">Submitted</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {submissions.map((sub) => (
                  <tr key={sub.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => onNavigate(`/students/${sub.studentId}`)}
                        className="font-medium text-slate-900 hover:text-indigo-700 text-left block"
                      >
                        {sub.studentName}
                      </button>
                      <span className="text-xs text-slate-500 font-mono-num">
                        {sub.studentCode}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate(`/assignments/${sub.assignmentId}`)
                        }
                        className="font-medium text-slate-800 hover:text-indigo-700 text-left"
                      >
                        {sub.assignmentTitle}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      {sub.submissionType === 'file' ? (
                        <button
                          type="button"
                          onClick={() => handleDownload(sub.id, sub.fileName)}
                          className="inline-flex items-center gap-1.5 text-indigo-700 hover:underline font-mono-num"
                        >
                          <Download className="w-3.5 h-3.5" />
                          {sub.fileName}
                        </button>
                      ) : (
                        <a
                          href={sub.linkUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-indigo-700 hover:underline"
                        >
                          Open Link
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 font-mono-num">
                      {new Date(sub.submittedAt).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-4">
                      <StatusTag status={sub.status} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setReviewing(sub);
                          setFeedback(sub.mentorFeedback || '');
                        }}
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        {sub.mentorFeedback ? 'Edit Feedback' : 'Review'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={Boolean(reviewing)}
        onClose={() => setReviewing(null)}
        title={`Review Submission · ${reviewing?.studentName || ''}`}
        description={reviewing?.assignmentTitle}
      >
        <form onSubmit={handleReviewSubmit} className="space-y-4">
          {reviewing?.studentNotes && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700">
              <strong className="text-slate-900">Student notes:</strong>{' '}
              {reviewing.studentNotes}
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Mentor Feedback
            </label>
            <textarea
              rows={4}
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder="Provide constructive review comments..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>
          <div className="flex items-center justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setReviewing(null)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save Review'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
