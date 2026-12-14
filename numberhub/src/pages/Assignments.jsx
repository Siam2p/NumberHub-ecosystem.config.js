import React, { useEffect, useState } from 'react';
import { assignmentApi } from '../services/api';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { Badge } from '../components/Badge';
import { Modal } from '../components/Modal';
import { Pagination } from '../components/Pagination';
import { ClipboardList, Search, Filter, AlertTriangle, RefreshCw } from 'lucide-react';

export const Assignments = () => {
  const [assignments, setAssignments] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [releaseModalOpen, setReleaseModalOpen] = useState(false);
  const [selectedAssignment, setSelectedAssignment] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const fetchAssignments = async () => {
    try {
      setLoading(true);
      const res = await assignmentApi.getAssignments({
        page,
        limit: 15,
        status: statusFilter || undefined,
      });
      if (res.data?.success) {
        setAssignments(res.data.assignments);
        setPagination(res.data.pagination);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAssignments();
  }, [page, statusFilter]);

  const openReleaseModal = (a) => {
    setSelectedAssignment(a);
    setReleaseModalOpen(true);
  };

  const handleForceRelease = async () => {
    if (!selectedAssignment) return;
    setSubmitting(true);
    try {
      await assignmentApi.releaseAssignment(selectedAssignment._id, 'admin_revoked');
      setReleaseModalOpen(false);
      setSelectedAssignment(null);
      fetchAssignments();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to release assignment');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="sm:flex sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Number Allocations & Rentals
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Track active user leases, expiration times, and perform administrative force releases.
          </p>
        </div>
        <button
          onClick={fetchAssignments}
          className="mt-3 sm:mt-0 inline-flex items-center px-3.5 py-2 rounded-xl text-sm font-semibold border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
        >
          <RefreshCw className="w-4 h-4 mr-2" />
          Refresh
        </button>
      </div>

      {/* Filter */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <Filter className="w-4 h-4 text-slate-400" />
          <span className="text-sm font-medium text-slate-600 dark:text-slate-400">Status:</span>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white"
          >
            <option value="">All Allocations</option>
            <option value="active">Active Only</option>
            <option value="released">Released</option>
            <option value="expired">Expired</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        {loading ? (
          <LoadingSpinner text="Fetching assignments..." />
        ) : assignments.length === 0 ? (
          <div className="p-12 text-center text-slate-400">
            <ClipboardList className="w-10 h-10 mx-auto mb-3 opacity-50" />
            <h4 className="font-semibold text-slate-700 dark:text-slate-300">No assignments found</h4>
            <p className="text-xs mt-1">Assignments are created when users rent numbers from the Telegram bot.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wider font-semibold border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-6 py-3.5">Assigned Number</th>
                  <th className="px-6 py-3.5">Telegram User</th>
                  <th className="px-6 py-3.5">Started</th>
                  <th className="px-6 py-3.5">Expires</th>
                  <th className="px-6 py-3.5">Status</th>
                  <th className="px-6 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {assignments.map((a) => (
                  <tr key={a._id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition">
                    <td className="px-6 py-4 font-mono font-bold text-slate-900 dark:text-white">
                      {a.phoneNumberId?.number || 'Unknown'}
                    </td>
                    <td className="px-6 py-4">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {a.userId?.username ? `@${a.userId.username}` : a.userId?.firstName || 'User'}
                      </div>
                      <div className="text-xs font-mono text-slate-400">
                        ID: {a.userId?.telegramId}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-xs text-slate-500 dark:text-slate-400">
                      {new Date(a.startedAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                    </td>
                    <td className="px-6 py-4 text-xs text-slate-500 dark:text-slate-400">
                      {new Date(a.expiresAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                    </td>
                    <td className="px-6 py-4">
                      <Badge status={a.status} />
                    </td>
                    <td className="px-6 py-4 text-right">
                      {a.status === 'active' && (
                        <button
                          onClick={() => openReleaseModal(a)}
                          className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-rose-500/20 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
                        >
                          Force Release
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Pagination pagination={pagination} onPageChange={(p) => setPage(p)} />
      </div>

      {/* Release Confirmation Modal */}
      <Modal
        isOpen={releaseModalOpen}
        onClose={() => setReleaseModalOpen(false)}
        title="Confirm Forced Release"
        footer={
          <>
            <button
              onClick={() => setReleaseModalOpen(false)}
              className="px-4 py-2 text-sm font-semibold rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              Cancel
            </button>
            <button
              onClick={handleForceRelease}
              disabled={submitting}
              className="px-4 py-2 text-sm font-semibold rounded-xl text-white bg-rose-600 hover:bg-rose-700 transition"
            >
              {submitting ? 'Releasing...' : 'Force Release'}
            </button>
          </>
        }
      >
        <div className="flex items-start space-x-3">
          <AlertTriangle className="w-6 h-6 text-amber-500 shrink-0 mt-0.5" />
          <div className="text-sm text-slate-600 dark:text-slate-300">
            <p className="font-semibold text-slate-900 dark:text-white">
              Release {selectedAssignment?.phoneNumberId?.number}?
            </p>
            <p className="mt-1">
              This will immediately terminate the assignment for Telegram user{' '}
              <span className="font-mono font-semibold">
                {selectedAssignment?.userId?.telegramId}
              </span>{' '}
              and return the number to the available inventory.
            </p>
          </div>
        </div>
      </Modal>
    </div>
  );
};
