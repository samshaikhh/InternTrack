import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Search, UserCheck } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import {
  AlertBanner,
  Card,
  EmptyState,
  TableSkeleton,
} from '../components/ui.tsx';

interface AbsentStudentsPageProps {
  onNavigate: (path: string) => void;
}

export const AbsentStudentsPage: React.FC<AbsentStudentsPageProps> = ({
  onNavigate,
}) => {
  const [range, setRange] = useState<'today' | 'week' | 'month' | 'custom' | 'all'>(
    'month'
  );
  const [startDate, setStartDate] = useState(
    new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)
  );
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [search, setSearch] = useState('');

  const [records, setRecords] = useState<any[]>([]);
  const [threshold, setThreshold] = useState(3);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAbsent = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const params = new URLSearchParams({ range });
      if (range === 'custom') {
        params.set('startDate', startDate);
        params.set('endDate', endDate);
      }
      if (search.trim()) params.set('q', search.trim());

      const res = await apiRequest(`/api/attendance/absent?${params.toString()}`);
      setRecords(res.records || []);
      setThreshold(res.frequentAbsenceThreshold || 3);
    } catch (err: any) {
      setError(err?.message || 'Failed to load absent student records.');
    } finally {
      setLoading(false);
    }
  }, [range, startDate, endDate, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadAbsent();
    }, 180);
    return () => clearTimeout(timer);
  }, [loadAbsent]);

  const frequentCount = new Set(
    records.filter((r) => r.isFrequentAbsentee).map((r) => r.studentId)
  ).size;

  return (
    <div className="space-y-5">
      {error && <AlertBanner type="error" message={error} />}

      {/* Summary Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Absence Incidents (Filtered)</p>
          <p className="text-2xl font-semibold text-red-700 font-mono-num mt-1">
            {records.length}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">
            Frequent Absentees ({threshold}+ absences)
          </p>
          <p className="text-2xl font-semibold text-slate-900 font-mono-num mt-1">
            {frequentCount}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Frequent Absence Threshold</p>
          <p className="text-2xl font-semibold text-indigo-700 font-mono-num mt-1">
            {threshold} days
          </p>
        </Card>
      </div>

      {/* Filters */}
      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {[
              { id: 'today', label: 'Today' },
              { id: 'week', label: 'This Week' },
              { id: 'month', label: 'This Month' },
              { id: 'custom', label: 'Custom Range' },
              { id: 'all', label: 'All Time' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRange(tab.id as any)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  range === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative flex-1 min-w-[220px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student or remark..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>
        </div>

        {range === 'custom' && (
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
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
          </div>
        )}
      </Card>

      {/* Table */}
      <Card className="overflow-hidden">
        {loading ? (
          <TableSkeleton rows={6} />
        ) : records.length === 0 ? (
          <EmptyState
            icon={<UserCheck className="w-5 h-5" />}
            title="No absent records for this period"
            description="No students were recorded absent within the selected date range."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Student Name</th>
                  <th className="py-3 px-4">Student Email</th>
                  <th className="py-3 px-4">Date of Absence</th>
                  <th className="py-3 px-4 text-right">Total Absences</th>
                  <th className="py-3 px-4">Last Absent Date</th>
                  <th className="py-3 px-4">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {records.map((r) => (
                  <tr
                    key={r.recordId}
                    className={
                      r.isFrequentAbsentee
                        ? 'bg-red-50/50 hover:bg-red-50/80'
                        : 'hover:bg-slate-50'
                    }
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onNavigate(`/students/${r.studentId}`)}
                          className="font-medium text-slate-900 hover:text-indigo-700 text-left"
                        >
                          {r.studentName}
                        </button>
                        {r.isFrequentAbsentee && (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md bg-red-100 text-red-800 border border-red-200"
                            title={`Reached ${threshold}+ total absences`}
                          >
                            <AlertTriangle className="w-3 h-3" />
                            Frequent
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-slate-500 font-mono-num">
                        {r.studentCode}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      {r.studentEmail}
                    </td>
                    <td className="py-3 px-4 font-mono-num text-xs text-slate-800">
                      {r.sessionDate}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-red-700">
                      {r.totalAbsences}
                    </td>
                    <td className="py-3 px-4 font-mono-num text-xs text-slate-600">
                      {r.lastAbsentDate}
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
    </div>
  );
};
