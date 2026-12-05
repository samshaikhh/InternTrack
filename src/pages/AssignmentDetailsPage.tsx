import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Download,
  ExternalLink,
  FileUp,
  Link2,
  MessageSquare,
} from 'lucide-react';
import { apiRequest, downloadAuthenticatedFile } from '../lib/api.ts';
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

interface AssignmentDetailsPageProps {
  assignmentId: number;
  onNavigate: (path: string) => void;
}

export const AssignmentDetailsPage: React.FC<AssignmentDetailsPageProps> = ({
  assignmentId,
  onNavigate,
}) => {
  const { user, refreshNotifications } = useAuth();
  const isMentor = user?.role === 'mentor';

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Student submission form
  const [submissionType, setSubmissionType] = useState<'file' | 'link'>('file');
  const [file, setFile] = useState<File | null>(null);
  const [linkUrl, setLinkUrl] = useState('');
  const [studentNotes, setStudentNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Mentor feedback modal
  const [reviewingItem, setReviewingItem] = useState<any>(null);
  const [feedbackText, setFeedbackText] = useState('');
  const [savingReview, setSavingReview] = useState(false);

  const loadDetails = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await apiRequest(`/api/assignments/${assignmentId}`);
      setData(res);
      if (res.mySubmission) {
        setStudentNotes(res.mySubmission.studentNotes || '');
        if (res.mySubmission.submissionType === 'link') {
          setSubmissionType('link');
          setLinkUrl(res.mySubmission.linkUrl || '');
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load assignment.');
    } finally {
      setLoading(false);
    }
  }, [assignmentId]);

  useEffect(() => {
    loadDetails();
  }, [loadDetails]);

  const handleDownloadReference = async () => {
    if (!data?.assignment?.referenceFileName) return;
    try {
      await downloadAuthenticatedFile(
        `/api/files/reference/${assignmentId}`,
        data.assignment.referenceFileName
      );
    } catch (err: any) {
      setError(err?.message || 'Failed to download reference file.');
    }
  };

  const handleDownloadSubmission = async (submissionId: number, fileName: string) => {
    try {
      await downloadAuthenticatedFile(
        `/api/files/submission/${submissionId}`,
        fileName || 'submission'
      );
    } catch (err: any) {
      setError(err?.message || 'Failed to download submission file.');
    }
  };

  const handleStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const formData = new FormData();
      formData.append('submissionType', submissionType);
      formData.append('studentNotes', studentNotes);
      if (submissionType === 'file') {
        if (!file) {
          setError('Please select a file to upload.');
          setSubmitting(false);
          return;
        }
        formData.append('file', file);
      } else {
        formData.append('linkUrl', linkUrl.trim());
      }

      await apiRequest(`/api/assignments/${assignmentId}/submit`, {
        method: 'POST',
        body: formData,
      });

      setFile(null);
      setSuccessMsg('Your assignment submission has been saved.');
      await loadDetails();
      await refreshNotifications();
    } catch (err: any) {
      setError(err?.message || 'Failed to submit assignment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewingItem?.submission?.id) return;
    setSavingReview(true);
    try {
      await apiRequest(`/api/assignments/submissions/${reviewingItem.submission.id}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ mentorFeedback: feedbackText }),
      });
      setReviewingItem(null);
      setSuccessMsg(`Saved feedback for ${reviewingItem.fullName}.`);
      await loadDetails();
    } catch (err: any) {
      setError(err?.message || 'Failed to save feedback.');
    } finally {
      setSavingReview(false);
    }
  };

  if (loading) {
    return (
      <Card>
        <TableSkeleton rows={5} />
      </Card>
    );
  }

  if (!data?.assignment) {
    return (
      <div className="space-y-4">
        <Button variant="outline" size="sm" onClick={() => onNavigate('/assignments')}>
          <ArrowLeft className="w-4 h-4" />
          Back to Assignments
        </Button>
        <AlertBanner type="error" message={error || 'Assignment not found.'} />
      </div>
    );
  }

  const assignment = data.assignment;
  const mySub = data.mySubmission;
  const canSubmit = !mySub || assignment.allowResubmission;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Button variant="outline" size="sm" onClick={() => onNavigate('/assignments')}>
          <ArrowLeft className="w-4 h-4" />
          Back to Assignments
        </Button>
      </div>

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

      {/* Assignment Brief */}
      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-slate-900">
              {assignment.title}
            </h2>
            <p className="text-xs text-slate-500 mt-1 font-mono-num">
              Posted by {assignment.createdByName} · Deadline:{' '}
              {new Date(assignment.deadline).toLocaleString()}
            </p>
          </div>
          {!isMentor && <StatusTag status={data.effectiveStatus} />}
        </div>

        <div className="mt-5 text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
          {assignment.description}
        </div>

        {assignment.referenceFileName && (
          <div className="mt-6 pt-5 border-t border-slate-200 flex items-center justify-between gap-4">
            <div className="text-xs text-slate-600">
              <span className="font-medium text-slate-900">Reference Document:</span>{' '}
              <span className="font-mono-num">{assignment.referenceFileName}</span>
            </div>
            <Button variant="outline" size="sm" onClick={handleDownloadReference}>
              <Download className="w-3.5 h-3.5" />
              Download Reference
            </Button>
          </div>
        )}
      </Card>

      {/* Student Submission Area */}
      {!isMentor && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card className="lg:col-span-7 p-6">
            <h3 className="text-sm font-semibold text-slate-900">
              {mySub ? 'Your Submission' : 'Submit Assignment'}
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Accepted formats: PDF, DOCX, PPTX, ZIP, JPG, PNG (max 15 MB) or an external link.
            </p>

            {mySub && (
              <div className="mt-4 p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-900">Current Turn-in</span>
                  <StatusTag status={mySub.status} />
                </div>
                <p className="text-slate-500 font-mono-num">
                  Submitted {new Date(mySub.submittedAt).toLocaleString()}
                </p>
                {mySub.submissionType === 'file' ? (
                  <div className="flex items-center justify-between pt-1">
                    <span className="font-mono-num text-slate-800">
                      {mySub.fileName}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        handleDownloadSubmission(mySub.id, mySub.fileName)
                      }
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </Button>
                  </div>
                ) : (
                  <a
                    href={mySub.linkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-indigo-700 hover:underline pt-1"
                  >
                    {mySub.linkUrl}
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {mySub.studentNotes && (
                  <p className="text-slate-600 pt-1">Notes: {mySub.studentNotes}</p>
                )}
              </div>
            )}

            {canSubmit ? (
              <form onSubmit={handleStudentSubmit} className="mt-5 space-y-4">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
                  <button
                    type="button"
                    onClick={() => setSubmissionType('file')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md ${
                      submissionType === 'file'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    <FileUp className="w-3.5 h-3.5" />
                    Upload File
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubmissionType('link')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md ${
                      submissionType === 'link'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    Submit Link
                  </button>
                </div>

                {submissionType === 'file' ? (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Select File *
                    </label>
                    <input
                      type="file"
                      accept=".pdf,.docx,.pptx,.zip,.jpg,.jpeg,.png"
                      onChange={(e) => setFile(e.target.files?.[0] || null)}
                      className="w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-medium file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Submission Link URL *
                    </label>
                    <input
                      type="url"
                      required
                      value={linkUrl}
                      onChange={(e) => setLinkUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Notes for Mentor (optional)
                  </label>
                  <textarea
                    rows={3}
                    value={studentNotes}
                    onChange={(e) => setStudentNotes(e.target.value)}
                    placeholder="Add any context or notes about your work..."
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  />
                </div>

                <Button type="submit" disabled={submitting}>
                  {submitting
                    ? 'Submitting...'
                    : mySub
                    ? 'Resubmit Assignment'
                    : 'Submit Assignment'}
                </Button>
              </form>
            ) : (
              <p className="mt-4 text-xs text-slate-500">
                Resubmission is disabled for this assignment.
              </p>
            )}
          </Card>

          <Card className="lg:col-span-5 p-6">
            <h3 className="text-sm font-semibold text-slate-900">Mentor Feedback</h3>
            {mySub?.mentorFeedback ? (
              <div className="mt-4 space-y-2">
                <p className="text-xs text-slate-500 font-mono-num">
                  Reviewed{' '}
                  {mySub.reviewedAt
                    ? new Date(mySub.reviewedAt).toLocaleString()
                    : ''}
                </p>
                <div className="p-4 rounded-lg bg-emerald-50/70 border border-emerald-200 text-sm text-slate-800 whitespace-pre-wrap">
                  {mySub.mentorFeedback}
                </div>
              </div>
            ) : (
              <EmptyState
                icon={<MessageSquare className="w-5 h-5" />}
                title="No mentor feedback yet"
                description="Once your mentor reviews your submission, their feedback will appear here."
              />
            )}
          </Card>
        </div>
      )}

      {/* Mentor Roster & Submissions Table */}
      {isMentor && (
        <Card className="overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Student Submission Status
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Download submitted files or add mentor review feedback
              </p>
            </div>
          </div>

          {!data.studentRoster || data.studentRoster.length === 0 ? (
            <EmptyState
              title="No students assigned"
              description="No active students are currently targeted by this assignment."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Student</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Submission</th>
                    <th className="py-3 px-4">Submitted At</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {data.studentRoster.map((row: any) => (
                    <tr key={row.studentId} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">
                          {row.fullName}
                        </div>
                        <div className="text-xs text-slate-500 font-mono-num">
                          {row.studentCode}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <StatusTag status={row.status} />
                      </td>
                      <td className="py-3 px-4 text-xs">
                        {!row.submission ? (
                          <span className="text-slate-400">Not submitted</span>
                        ) : row.submission.submissionType === 'file' ? (
                          <button
                            type="button"
                            onClick={() =>
                              handleDownloadSubmission(
                                row.submission.id,
                                row.submission.fileName
                              )
                            }
                            className="inline-flex items-center gap-1.5 text-indigo-700 hover:underline font-mono-num"
                          >
                            <Download className="w-3.5 h-3.5" />
                            {row.submission.fileName}
                          </button>
                        ) : (
                          <a
                            href={row.submission.linkUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-indigo-700 hover:underline"
                          >
                            External Link
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 font-mono-num">
                        {row.submission
                          ? new Date(row.submission.submittedAt).toLocaleString()
                          : '—'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {row.submission && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setReviewingItem(row);
                              setFeedbackText(row.submission.mentorFeedback || '');
                            }}
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            {row.submission.mentorFeedback ? 'Edit Feedback' : 'Review'}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Mentor Review Modal */}
      <Modal
        open={Boolean(reviewingItem)}
        onClose={() => setReviewingItem(null)}
        title={`Review Submission · ${reviewingItem?.fullName || ''}`}
        description={
          reviewingItem?.submission?.studentNotes
            ? `Student notes: ${reviewingItem.submission.studentNotes}`
            : undefined
        }
      >
        <form onSubmit={handleSaveReview} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Mentor Feedback
            </label>
            <textarea
              rows={4}
              value={feedbackText}
              onChange={(e) => setFeedbackText(e.target.value)}
              placeholder="Write constructive feedback for this submission..."
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>
          <div className="flex items-center justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setReviewingItem(null)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={savingReview}>
              {savingReview ? 'Saving...' : 'Mark Reviewed & Save Feedback'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
