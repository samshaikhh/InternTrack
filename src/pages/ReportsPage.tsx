import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, Download } from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import { apiRequest, downloadAuthenticatedFile } from '../lib/api.ts';
import {
  AlertBanner,
  Button,
  Card,
  EmptyState,
  StatusTag,
  TableSkeleton,
} from '../components/ui.tsx';

export const ReportsPage: React.FC = () => {
  const [reportType, setReportType] = useState<
    'daily' | 'monthly' | 'student' | 'student_sessions' | 'absent'
  >('daily');
  const [startDate, setStartDate] = useState(
    new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)
  );
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [sessionName, setSessionName] = useState('');
  const [studentId, setStudentId] = useState<string>('');

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const buildQuery = useCallback(() => {
    const params = new URLSearchParams({ type: reportType });
    if (reportType === 'monthly') {
      params.set('month', month);
    } else {
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);
    }
    if (sessionName) params.set('sessionName', sessionName);
    if (reportType === 'student_sessions' && studentId) {
      params.set('studentId', studentId);
    }
    return params.toString();
  }, [reportType, month, startDate, endDate, sessionName, studentId]);

  const loadReport = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await apiRequest(`/api/reports/attendance?${buildQuery()}`);
      setData(res);
      if (res.type === 'student_sessions' && res.student?.id && !studentId) {
        setStudentId(String(res.student.id));
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load attendance report.');
    } finally {
      setLoading(false);
    }
  }, [buildQuery, studentId]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleExportCsv = async () => {
    setExporting(true);
    setError(null);
    try {
      await downloadAuthenticatedFile(
        `/api/reports/export?${buildQuery()}`,
        `interntrack-${reportType}-report.csv`
      );
    } catch (err: any) {
      setError(err?.message || 'Failed to export CSV.');
    } finally {
      setExporting(false);
    }
  };

  const rows = data?.rows || [];
  const distinctSessionNames: string[] = data?.distinctSessionNames || [];
  const studentsList: any[] = data?.studentsList || [];

  return (
    <div className="space-y-5">
      {error && (
        <AlertBanner
          type="error"
          message={error}
          onDismiss={() => setError(null)}
        />
      )}

      {/* Report Controls */}
      <Card className="p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {[
              { id: 'daily', label: 'Session-Wise' },
              { id: 'monthly', label: 'Monthly Report' },
              { id: 'student', label: 'Student-wise' },
              { id: 'student_sessions', label: 'Student Sessions' },
              { id: 'absent', label: 'Absent Report' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setReportType(tab.id as any)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  reportType === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <Button
            variant="primary"
            size="sm"
            onClick={handleExportCsv}
            disabled={exporting}
          >
            <Download className="w-3.5 h-3.5" />
            {exporting ? 'Exporting...' : 'Export CSV (Excel)'}
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-3">
            {reportType === 'monthly' ? (
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500">Month</span>
                <input
                  type="month"
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                  className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg font-mono-num"
                />
              </div>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500">From</span>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500">To</span>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg font-mono-num"
                  />
                </div>
              </>
            )}

            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500">Session</span>
              <select
                value={sessionName}
                onChange={(e) => setSessionName(e.target.value)}
                className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg bg-white"
              >
                <option value="">All sessions</option>
                {distinctSessionNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>

            {reportType === 'student_sessions' && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500">Student</span>
                <select
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                  className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg bg-white min-w-[200px]"
                >
                  {studentsList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} ({s.studentCode})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* Student-wise Session Breakdown Summary */}
      {!loading && reportType === 'student_sessions' && data?.student && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <Card className="p-4">
            <p className="text-xs text-slate-500">Assigned Sessions</p>
            <p className="text-2xl font-semibold text-slate-900 font-mono-num mt-1">
              {rows.length}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Present</p>
            <p className="text-2xl font-semibold text-emerald-700 font-mono-num mt-1">
              {data.summary?.presentCount ?? 0}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Absent (Missed)</p>
            <p className="text-2xl font-semibold text-red-700 font-mono-num mt-1">
              {data.summary?.absentCount ?? 0}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Attendance %</p>
            <p className="text-2xl font-semibold text-indigo-700 font-mono-num mt-1">
              {data.summary?.attendancePercentage ?? 0}%
            </p>
          </Card>
        </div>
      )}

      {/* Chart */}
      {!loading &&
        rows.length > 0 &&
        reportType !== 'absent' &&
        reportType !== 'student_sessions' && (
          <Card className="p-6">
            <h3 className="text-sm font-semibold text-slate-900 mb-4">
              {reportType === 'daily'
                ? 'Session-Wise Attendance Comparison'
                : 'Student Attendance Percentage'}
            </h3>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                {reportType === 'daily' ? (
                  <BarChart
                    data={[...rows].reverse().slice(-20)}
                    margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip />
                    <Bar dataKey="present" name="Present" stackId="a" fill="#16a34a" />
                    <Bar dataKey="absent" name="Absent" stackId="a" fill="#dc2626" radius={[4, 4, 0, 0]} />
                  </BarChart>
                ) : (
                  <BarChart
                    data={rows.slice(0, 20)}
                    margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="fullName" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip />
                    <Bar
                      dataKey="attendancePercentage"
                      name="Attendance %"
                      fill="#4338ca"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                )}
              </ResponsiveContainer>
            </div>
          </Card>
        )}

      {/* Report Table */}
      <Card className="overflow-hidden">
        {loading ? (
          <TableSkeleton rows={6} />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<BarChart3 className="w-5 h-5" />}
            title="No report data for this selection"
            description="Adjust the date range, session filter, or record attendance sessions to populate this report."
          />
        ) : reportType === 'daily' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Date &amp; Time</th>
                  <th className="py-3 px-4">Session Name</th>
                  <th className="py-3 px-4 text-right">Assigned</th>
                  <th className="py-3 px-4 text-right">Present</th>
                  <th className="py-3 px-4 text-right">Absent</th>
                  <th className="py-3 px-4 text-right">Attendance %</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {rows.map((r: any) => (
                  <tr key={r.sessionId} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono-num text-xs text-slate-800 whitespace-nowrap">
                      <div>{r.sessionDate}</div>
                      {r.startTime && (
                        <div className="text-slate-500">
                          {r.startTime}
                          {r.endTime ? ` – ${r.endTime}` : ''}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-900 font-medium">
                      {r.title}
                      {r.isExcluded && (
                        <span className="ml-2 text-xs font-normal text-slate-400">
                          (Excluded)
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-slate-700">
                      {r.totalAssigned}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-emerald-700">
                      {r.present}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-red-700">
                      {r.absent}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-slate-900">
                      {r.isExcluded ? '—' : `${r.attendancePercentage}%`}
                    </td>
                    <td className="py-3 px-4">
                      <StatusTag status={r.sessionStatus} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : reportType === 'student_sessions' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Date &amp; Time</th>
                  <th className="py-3 px-4">Session Name</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {rows.map((r: any) => (
                  <tr key={r.sessionId} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono-num text-xs text-slate-800 whitespace-nowrap">
                      <div>{r.sessionDate}</div>
                      {r.startTime && (
                        <div className="text-slate-500">
                          {r.startTime}
                          {r.endTime ? ` – ${r.endTime}` : ''}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900">
                      {r.title}
                      {r.isExcluded && (
                        <span className="ml-2 text-xs font-normal text-slate-400">
                          (Excluded)
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <StatusTag status={r.status} />
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">{r.remark}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : reportType === 'monthly' || reportType === 'student' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Student</th>
                  <th className="py-3 px-4">ID</th>
                  <th className="py-3 px-4">Batch</th>
                  <th className="py-3 px-4 text-right">Eligible</th>
                  <th className="py-3 px-4 text-right">Present</th>
                  <th className="py-3 px-4 text-right">Absent</th>
                  <th className="py-3 px-4 text-right">Attendance %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {rows.map((r: any) => (
                  <tr key={r.studentId} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{r.fullName}</div>
                      <div className="text-xs text-slate-500">{r.email}</div>
                    </td>
                    <td className="py-3 px-4 font-mono-num text-xs text-slate-700">
                      {r.studentCode}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">{r.batch}</td>
                    <td className="py-3 px-4 text-right font-mono-num text-slate-700">
                      {r.eligibleSessions}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-emerald-700">
                      {r.presentCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-red-700">
                      {r.absentCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-indigo-700">
                      {r.attendancePercentage}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Student Name</th>
                  <th className="py-3 px-4">Session</th>
                  <th className="py-3 px-4">Date of Absence</th>
                  <th className="py-3 px-4 text-right">Total Absences</th>
                  <th className="py-3 px-4">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {rows.map((r: any) => (
                  <tr key={r.recordId} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{r.studentName}</div>
                      <div className="text-xs text-slate-500 font-mono-num">
                        {r.studentCode}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-slate-800">
                      {r.sessionTitle}
                    </td>
                    <td className="py-3 px-4 font-mono-num text-xs text-slate-800">
                      {r.sessionDate}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-red-700">
                      {r.totalAbsences}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">{r.remark}</td>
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
