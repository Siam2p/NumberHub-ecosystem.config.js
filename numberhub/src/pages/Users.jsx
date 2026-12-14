import React, { useEffect, useState } from 'react';
import { userApi } from '../services/api';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { Badge } from '../components/Badge';
import { Modal } from '../components/Modal';
import { Pagination } from '../components/Pagination';
import {
  Search,
  ShieldAlert,
  ShieldCheck,
  UserX,
  AlertCircle,
  RefreshCw,
  Eye,
  FileText,
  DollarSign,
  PhoneCall,
  Clock,
  Save,
  CheckCircle,
} from 'lucide-react';

export const Users = () => {
  const [users, setUsers] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selectedUser, setSelectedUser] = useState(null);
  const [blockModalOpen, setBlockModalOpen] = useState(false);
  const [blockReason, setBlockReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // History & Details Modal state
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [userHistory, setUserHistory] = useState(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [userEditData, setUserEditData] = useState({
    adminNotes: '',
    balance: 0,
  });
  const [saveUserSuccess, setSaveUserSuccess] = useState(false);

  const fetchUsers = async () => {
    try {
      setLoading(true);
      setError('');
      const res = await userApi.getUsers({ page, limit: 15, search });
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
  }, [page]);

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

  const openHistoryModal = async (user) => {
    setSelectedUser(user);
    setUserEditData({
      adminNotes: user.adminNotes || '',
      balance: user.balance || 0,
    });
    setHistoryModalOpen(true);
    setHistoryLoading(true);
    setSaveUserSuccess(false);

    try {
      const res = await userApi.getUserHistory(user._id);
      if (res.data?.success) {
        setUserHistory(res.data.history);
        if (res.data.user) {
          setUserEditData({
            adminNotes: res.data.user.adminNotes || '',
            balance: res.data.user.balance || 0,
          });
        }
      }
    } catch (err) {
      console.error('Failed to load user history:', err);
    } finally {
      setHistoryLoading(false);
    }
  };

  const handleSaveUserNotesAndBalance = async (e) => {
    e.preventDefault();
    if (!selectedUser) return;
    setSubmitting(true);
    setSaveUserSuccess(false);
    try {
      await userApi.updateUser(selectedUser._id, userEditData);
      setSaveUserSuccess(true);
      fetchUsers();
      setTimeout(() => setSaveUserSuccess(false), 3000);
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update user notes/balance');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="sm:flex sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Telegram Users & Account History
            </h1>
            {pagination && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
                Total Users: {pagination.total}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            View user profiles, search, manage account balances, add admin notes, and inspect activity history.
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
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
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
                  <th className="px-6 py-3.5">Balance</th>
                  <th className="px-6 py-3.5">Deposited</th>
                  <th className="px-6 py-3.5">Registered</th>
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
                    <td className="px-6 py-4">
                      <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                        ${Number(u.balance || 0).toFixed(2)} USDT
                      </span>
                    </td>
                    <td className="px-6 py-4 font-mono text-xs text-slate-500 dark:text-slate-400">
                      ${Number(u.totalDeposited || 0).toFixed(2)}
                    </td>
                    <td className="px-6 py-4 text-xs text-slate-500 dark:text-slate-400">
                      {new Date(u.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-6 py-4">
                      {u.isBlocked ? (
                        <Badge variant="blocked" text="Blocked" />
                      ) : (
                        <Badge variant="active" text="Active" />
                      )}
                    </td>
                    <td className="px-6 py-4 text-right space-x-2">
                      <button
                        onClick={() => openHistoryModal(u)}
                        className="inline-flex items-center text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                      >
                        <Eye className="w-3.5 h-3.5 mr-1" />
                        Account History
                      </button>

                      <button
                        onClick={() => openBlockModal(u)}
                        className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg border transition ${
                          u.isBlocked
                            ? 'border-emerald-500/20 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                            : 'border-rose-500/20 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                        }`}
                      >
                        {u.isBlocked ? 'Unblock' : 'Block'}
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

      {/* Account Profile, History & Notes Modal */}
      <Modal
        isOpen={historyModalOpen}
        onClose={() => setHistoryModalOpen(false)}
        title={`Account History: ${selectedUser?.firstName || selectedUser?.username || selectedUser?.telegramId}`}
        footer={
          <button
            onClick={() => setHistoryModalOpen(false)}
            className="px-4 py-2 text-sm font-semibold rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            Close
          </button>
        }
      >
        <div className="space-y-6 max-h-[75vh] overflow-y-auto pr-1">
          {/* Quick Stats Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl">
              <span className="text-[11px] font-semibold uppercase text-slate-400 block">Telegram ID</span>
              <span className="text-sm font-bold font-mono text-slate-900 dark:text-white">
                {selectedUser?.telegramId}
              </span>
            </div>
            <div className="p-3 bg-indigo-50 dark:bg-indigo-950/30 rounded-xl">
              <span className="text-[11px] font-semibold uppercase text-indigo-600 dark:text-indigo-400 block">
                Current Balance
              </span>
              <span className="text-base font-bold font-mono text-indigo-950 dark:text-indigo-200">
                ${Number(selectedUser?.balance || 0).toFixed(2)} USDT
              </span>
            </div>
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl">
              <span className="text-[11px] font-semibold uppercase text-slate-400 block">Total Deposited</span>
              <span className="text-sm font-bold font-mono text-emerald-600 dark:text-emerald-400">
                ${Number(selectedUser?.totalDeposited || 0).toFixed(2)} USDT
              </span>
            </div>
            <div className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl">
              <span className="text-[11px] font-semibold uppercase text-slate-400 block">Status</span>
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                {selectedUser?.isBlocked ? 'Suspended' : 'Active'}
              </span>
            </div>
          </div>

          {/* Admin Comments & Balance Form */}
          <form onSubmit={handleSaveUserNotesAndBalance} className="p-4 border border-slate-200 dark:border-slate-800 rounded-2xl bg-white dark:bg-slate-900 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center">
                <FileText className="w-4 h-4 mr-1.5 text-indigo-600" />
                Admin Notes & Comments
              </h4>
              {saveUserSuccess && (
                <span className="text-xs font-semibold text-emerald-600 flex items-center">
                  <CheckCircle className="w-3.5 h-3.5 mr-1" /> Notes Saved
                </span>
              )}
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">
                Internal notes/comments for this user (verified Binance ref, special requests, etc.):
              </label>
              <textarea
                rows={2}
                value={userEditData.adminNotes}
                onChange={(e) => setUserEditData({ ...userEditData, adminNotes: e.target.value })}
                placeholder="e.g. VIP client, manually verified transfer on Binance App reference #839210."
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <div className="flex items-center space-x-2">
                <label className="text-xs text-slate-500">Adjust Balance ($):</label>
                <input
                  type="number"
                  step="0.01"
                  value={userEditData.balance}
                  onChange={(e) => setUserEditData({ ...userEditData, balance: e.target.value })}
                  className="w-24 px-2.5 py-1 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono font-bold text-slate-900 dark:text-white"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold transition disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5 mr-1" />
                {submitting ? 'Saving...' : 'Update Notes & Balance'}
              </button>
            </div>
          </form>

          {/* Activity Tabs / Breakdown */}
          {historyLoading ? (
            <LoadingSpinner text="Loading user history..." />
          ) : (
            <div className="space-y-4">
              {/* Deposit History */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2 flex items-center">
                  <DollarSign className="w-4 h-4 mr-1 text-emerald-500" />
                  Binance Deposit History ({userHistory?.payments?.length || 0})
                </h4>
                {userHistory?.payments?.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">No deposit records found.</p>
                ) : (
                  <div className="border border-slate-100 dark:border-slate-800 rounded-xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-800/40 text-slate-500 font-semibold border-b border-slate-100 dark:border-slate-800">
                        <tr>
                          <th className="px-3 py-2">Order ID</th>
                          <th className="px-3 py-2">Amount</th>
                          <th className="px-3 py-2">TxID / Note</th>
                          <th className="px-3 py-2">Status</th>
                          <th className="px-3 py-2">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {userHistory?.payments?.map((p) => (
                          <tr key={p._id}>
                            <td className="px-3 py-2 font-mono">{p.merchantTradeNo}</td>
                            <td className="px-3 py-2 font-bold text-emerald-600 font-mono">
                              ${Number(p.amountUSDT).toFixed(2)}
                            </td>
                            <td className="px-3 py-2 font-mono text-[11px] text-slate-500">
                              {p.transactionId || 'None'}
                            </td>
                            <td className="px-3 py-2">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                  p.status === 'paid'
                                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                                    : p.status === 'pending_verification'
                                    ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                                }`}
                              >
                                {p.status}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-slate-400">
                              {new Date(p.createdAt).toLocaleDateString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Number Assignments History */}
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2 flex items-center">
                  <PhoneCall className="w-4 h-4 mr-1 text-indigo-500" />
                  Recent Number Leases ({userHistory?.assignments?.length || 0})
                </h4>
                {userHistory?.assignments?.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">No number leases recorded.</p>
                ) : (
                  <div className="border border-slate-100 dark:border-slate-800 rounded-xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-800/40 text-slate-500 font-semibold border-b border-slate-100 dark:border-slate-800">
                        <tr>
                          <th className="px-3 py-2">Phone Number</th>
                          <th className="px-3 py-2">Service</th>
                          <th className="px-3 py-2">OTP Code</th>
                          <th className="px-3 py-2">Status</th>
                          <th className="px-3 py-2">Time</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {userHistory?.assignments?.map((a) => (
                          <tr key={a._id}>
                            <td className="px-3 py-2 font-mono font-bold text-slate-900 dark:text-white">
                              {a.phoneNumberId?.number || 'Unknown'}
                            </td>
                            <td className="px-3 py-2 capitalize">{a.service || 'whatsapp'}</td>
                            <td className="px-3 py-2 font-mono font-bold text-indigo-600">
                              {a.lastOtp || '—'}
                            </td>
                            <td className="px-3 py-2">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                  a.status === 'active'
                                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                                }`}
                              >
                                {a.status}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-slate-400">
                              {new Date(a.startedAt).toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </Modal>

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
    </div>
  );
};
