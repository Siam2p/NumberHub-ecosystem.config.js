import React, { useEffect, useState } from 'react';
import { userApi } from '../services/api';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { Badge } from '../components/Badge';
import { Modal } from '../components/Modal';
import { Pagination } from '../components/Pagination';
import { Search, ShieldAlert, ShieldCheck, UserX, AlertCircle, RefreshCw } from 'lucide-react';

export const Users = () => {
  const [users, setUsers] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [selectedUser, setSelectedUser] = useState(null);
  const [blockModalOpen, setBlockModalOpen] = useState(false);
  const [balanceModalOpen, setBalanceModalOpen] = useState(false);
  const [balanceInput, setBalanceInput] = useState('0.00');
  const [blockReason, setBlockReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const fetchUsers = async () => {
    try {
      setLoading(true);
      setError('');
      const params = { page, limit: 15, search };
      if (statusFilter === 'blocked') {
        params.isBlocked = 'true';
      } else if (statusFilter) {
        params.approvalStatus = statusFilter;
      }
      const res = await userApi.getUsers(params);
      if (res.data?.success) {
        setUsers(res.data.users);
        setPagination(res.data.pagination);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to fetch users');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, [page, statusFilter]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    fetchUsers();
  };

  const openBlockModal = (user) => {
    setSelectedUser(user);
    setBlockReason(user.blockedReason || '');
    setBlockModalOpen(true);
  };

  const openBalanceModal = (user) => {
    setSelectedUser(user);
    setBalanceInput(Number(user.balance || 0).toFixed(2));
    setBalanceModalOpen(true);
  };

  const handleBalanceSave = async (e) => {
    e.preventDefault();
    if (!selectedUser) return;
    setSubmitting(true);
    try {
      await userApi.updateBalance(selectedUser._id, Math.max(0, Number(balanceInput) || 0));
      setBalanceModalOpen(false);
      setSelectedUser(null);
      fetchUsers();
    } catch (err) {
      alert(err.response?.data?.message || 'Error updating user balance');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBlockToggle = async () => {
    if (!selectedUser) return;
    setSubmitting(true);
    try {
      const newStatus = !selectedUser.isBlocked;
      await userApi.blockUser(selectedUser._id, newStatus, blockReason);
      setBlockModalOpen(false);
      setSelectedUser(null);
      fetchUsers();
    } catch (err) {
      alert(err.response?.data?.message || 'Error updating user block status');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoleToggle = async (user) => {
    const nextRole = user.role === 'admin' ? 'user' : 'admin';
    try {
      await userApi.updateRole(user._id, nextRole);
      fetchUsers();
    } catch (err) {
      alert(err.response?.data?.message || 'Error updating user role');
    }
  };

  const handleApprovalChange = async (user, approvalStatus) => {
    try {
      await userApi.updateApproval(user._id, approvalStatus);
      fetchUsers();
    } catch (err) {
      alert(err.response?.data?.message || 'Error updating approval status');
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="sm:flex sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Telegram Users
            </h1>
            {pagination && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
                Total Users: {pagination.total}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            View registered bot users and manage account access controls.
          </p>
        </div>
        <button
          onClick={fetchUsers}
          className="mt-3 sm:mt-0 inline-flex items-center px-3.5 py-2 rounded-xl text-sm font-semibold border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
        >
          <RefreshCw className="w-4 h-4 mr-2" />
          Refresh
        </button>
      </div>

      {/* Filter / Search Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm space-y-3">
        <form onSubmit={handleSearchSubmit} className="flex gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by Username, Telegram ID, or Name..."
              className="w-full pl-10 pr-4 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm rounded-xl transition"
          >
            Search
          </button>
        </form>
        <div className="flex flex-wrap gap-2">
          {[
            { label: 'All Users', value: '' },
            { label: 'Pending Requests', value: 'pending' },
            { label: 'Approved', value: 'approved' },
            { label: 'Rejected', value: 'rejected' },
            { label: 'Blocked', value: 'blocked' },
          ].map((tab) => (
            <button
              key={tab.value || 'all'}
              type="button"
              onClick={() => {
                setPage(1);
                setStatusFilter(tab.value);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                statusFilter === tab.value
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        {loading ? (
          <LoadingSpinner text="Fetching Telegram users..." />
        ) : error ? (
          <div className="p-8 text-center text-rose-500 flex flex-col items-center">
            <AlertCircle className="w-8 h-8 mb-2" />
            <p>{error}</p>
          </div>
        ) : users.length === 0 ? (
          <div className="p-12 text-center text-slate-400">
            <UserX className="w-10 h-10 mx-auto mb-3 opacity-50" />
            <h4 className="font-semibold text-slate-700 dark:text-slate-300">No users found</h4>
            <p className="text-xs mt-1">Users will appear once they interact with the Telegram bot.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wider font-semibold border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-6 py-3.5">User</th>
                  <th className="px-6 py-3.5">Telegram ID</th>
                  <th className="px-6 py-3.5">Registered</th>
                  <th className="px-6 py-3.5">Balance</th>
                  <th className="px-6 py-3.5">Role</th>
                  <th className="px-6 py-3.5">Status</th>
                  <th className="px-6 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {users.map((u) => (
                  <tr key={u._id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition">
                    <td className="px-6 py-4">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {u.firstName || ''} {u.lastName || ''}
                      </div>
                      <div className="text-xs text-slate-400">
                        {u.username ? `@${u.username}` : 'No username'}
                      </div>
                    </td>
                    <td className="px-6 py-4 font-mono text-xs text-slate-600 dark:text-slate-300">
                      {u.telegramId}
                    </td>
                    <td className="px-6 py-4 text-xs text-slate-500 dark:text-slate-400">
                      {new Date(u.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-6 py-4 font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      ${Number(u.balance || 0).toFixed(2)}
                    </td>
                    <td className="px-6 py-4">
                      <Badge variant={u.role} text={u.role} />
                    </td>
                    <td className="px-6 py-4">
                      {u.isBlocked ? (
                        <Badge variant="blocked" text="Blocked" />
                      ) : u.role === 'admin' || u.approvalStatus === 'approved' ? (
                        <Badge variant="approved" text="Approved" />
                      ) : u.approvalStatus === 'rejected' ? (
                        <Badge variant="rejected" text="Rejected" />
                      ) : (
                        <Badge variant="pending" text="Pending" />
                      )}
                    </td>
                    <td className="px-6 py-4 text-right space-x-2 whitespace-nowrap">
                      {u.role !== 'admin' && u.approvalStatus !== 'approved' && (
                        <button
                          onClick={() => handleApprovalChange(u, 'approved')}
                          className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition"
                        >
                          Approve
                        </button>
                      )}
                      {u.role !== 'admin' && u.approvalStatus !== 'approved' && u.approvalStatus !== 'rejected' && (
                        <button
                          onClick={() => handleApprovalChange(u, 'rejected')}
                          className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-rose-500/20 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
                        >
                          Reject
                        </button>
                      )}
                      <button
                        onClick={() => handleRoleToggle(u)}
                        className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-purple-500/20 text-purple-600 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-950/40 transition"
                      >
                        {u.role === 'admin' ? 'Make User' : 'Make Admin'}
                      </button>
                      <button
                        onClick={() => openBalanceModal(u)}
                        className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-indigo-500/20 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition"
                      >
                        Balance
                      </button>
                      <button
                        onClick={() => openBlockModal(u)}
                        className={`text-xs font-semibold px-3 py-1.5 rounded-lg border transition ${
                          u.isBlocked
                            ? 'border-emerald-500/20 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                            : 'border-rose-500/20 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                        }`}
                      >
                        {u.isBlocked ? 'Unblock' : 'Block User'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Pagination pagination={pagination} onPageChange={(p) => setPage(p)} />
      </div>

      {/* Block/Unblock Confirmation Modal */}
      <Modal
        isOpen={blockModalOpen}
        onClose={() => setBlockModalOpen(false)}
        title={selectedUser?.isBlocked ? 'Unblock User' : 'Suspend / Block User'}
        footer={
          <>
            <button
              onClick={() => setBlockModalOpen(false)}
              className="px-4 py-2 text-sm font-semibold rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              Cancel
            </button>
            <button
              onClick={handleBlockToggle}
              disabled={submitting}
              className={`px-4 py-2 text-sm font-semibold rounded-xl text-white transition ${
                selectedUser?.isBlocked
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-rose-600 hover:bg-rose-700'
              }`}
            >
              {submitting
                ? 'Processing...'
                : selectedUser?.isBlocked
                ? 'Confirm Unblock'
                : 'Confirm Block'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {selectedUser?.isBlocked
              ? `Are you sure you want to restore bot access for Telegram ID ${selectedUser?.telegramId}?`
              : `Blocking will immediately prevent Telegram ID ${selectedUser?.telegramId} from requesting numbers or receiving updates.`}
          </p>

          {!selectedUser?.isBlocked && (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                Block Reason (displayed to user)
              </label>
              <textarea
                rows={3}
                value={blockReason}
                onChange={(e) => setBlockReason(e.target.value)}
                placeholder="e.g. Excessive hoarding or automated abuse violation."
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white"
              />
            </div>
          )}
        </div>
      </Modal>

      {/* Edit Balance Modal */}
      <Modal
        isOpen={balanceModalOpen}
        onClose={() => setBalanceModalOpen(false)}
        title={`Update Balance — ${selectedUser?.firstName || selectedUser?.telegramId || ''}`}
        footer={
          <>
            <button
              onClick={() => setBalanceModalOpen(false)}
              className="px-4 py-2 text-sm font-semibold rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              Cancel
            </button>
            <button
              onClick={handleBalanceSave}
              disabled={submitting}
              className="px-4 py-2 text-sm font-semibold rounded-xl text-white bg-indigo-600 hover:bg-indigo-700 transition"
            >
              {submitting ? 'Saving...' : 'Save Balance'}
            </button>
          </>
        }
      >
        <form onSubmit={handleBalanceSave} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
              Balance (USD)
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              required
              value={balanceInput}
              onChange={(e) => setBalanceInput(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white font-mono"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
};
