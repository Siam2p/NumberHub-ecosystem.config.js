import React, { useEffect, useState } from 'react';
import { paymentApi } from '../services/api';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { Badge } from '../components/Badge';
import { Modal } from '../components/Modal';
import { CreditCard, CheckCircle, XCircle, Clock, Search, RefreshCw, MessageSquare, Check, X } from 'lucide-react';

export const Payments = () => {
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [actionLoading, setActionLoading] = useState(null);

  // Approval Modal state
  const [approveModalOpen, setApproveModalOpen] = useState(false);
  const [selectedPayment, setSelectedPayment] = useState(null);
  const [approvalNote, setApprovalNote] = useState('');

  // Rejection Modal state
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');

  const fetchPayments = async () => {
    try {
      setLoading(true);
      const res = await paymentApi.getPayments(statusFilter ? { status: statusFilter } : {});
      if (res.data?.success) {
        setPayments(res.data.payments);
      }
    } catch (err) {
      console.error('Error fetching payments:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPayments();
  }, [statusFilter]);

  const openApproveModal = (p) => {
    setSelectedPayment(p);
    setApprovalNote(`Verified on Binance Pay ID: ${p.transactionId || 'Manual verification'}`);
    setApproveModalOpen(true);
  };

  const confirmApprove = async () => {
    if (!selectedPayment) return;
    try {
      setActionLoading(selectedPayment._id);
      await paymentApi.approvePayment(selectedPayment._id, { adminNote: approvalNote });
      setApproveModalOpen(false);
      setSelectedPayment(null);
      fetchPayments();
    } catch (err) {
      alert(err.response?.data?.message || 'Error approving deposit');
    } finally {
      setActionLoading(null);
    }
  };

  const openRejectModal = (p) => {
    setSelectedPayment(p);
    setRejectionReason('Payment transaction could not be verified on Binance.');
    setRejectModalOpen(true);
  };

  const confirmReject = async () => {
    if (!selectedPayment) return;
    try {
      setActionLoading(selectedPayment._id);
      await paymentApi.rejectPayment(selectedPayment._id, rejectionReason);
      setRejectModalOpen(false);
      setSelectedPayment(null);
      fetchPayments();
    } catch (err) {
      alert(err.response?.data?.message || 'Error rejecting deposit');
    } finally {
      setActionLoading(null);
    }
  };

  const filtered = payments.filter((p) => {
    const term = filter.toLowerCase();
    const tradeNo = (p.merchantTradeNo || '').toLowerCase();
    const txId = (p.transactionId || '').toLowerCase();
    const telegramId = (p.telegramId || '').toLowerCase();
    const userName = (p.userId?.firstName || p.userId?.username || '').toLowerCase();
    return tradeNo.includes(term) || txId.includes(term) || telegramId.includes(term) || userName.includes(term);
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="sm:flex sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Binance Deposits & Verification Center
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Review submitted Binance Pay IDs, verify transactions, attach admin comments, and approve deposits.
          </p>
        </div>
        <button
          onClick={fetchPayments}
          className="mt-3 sm:mt-0 inline-flex items-center px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-sm rounded-xl transition"
        >
          <RefreshCw className="w-4 h-4 mr-2" />
          Refresh
        </button>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3.5 top-3 text-slate-400" />
          <input
            type="text"
            placeholder="Search by Order ID, Binance Pay ID/TxID, Username, or Telegram ID..."
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white"
        >
          <option value="">All Statuses</option>
          <option value="pending_verification">Pending Verification</option>
          <option value="paid">Approved / Paid</option>
          <option value="pending">Awaiting User Submission</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      {/* Table */}
      {loading ? (
        <LoadingSpinner text="Loading deposits..." />
      ) : filtered.length === 0 ? (
        <div className="p-12 text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl">
          <CreditCard className="w-12 h-12 mx-auto text-slate-300 dark:text-slate-700 mb-3" />
          <h3 className="text-base font-bold text-slate-700 dark:text-slate-300">No deposits found</h3>
          <p className="text-sm text-slate-400 mt-1">Deposits made by users in Telegram will show up here.</p>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-600 dark:text-slate-400">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-xs uppercase font-semibold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-6 py-4">Order ID & Date</th>
                  <th className="px-6 py-4">User</th>
                  <th className="px-6 py-4">Amount</th>
                  <th className="px-6 py-4">Submitted Binance ID / TxID</th>
                  <th className="px-6 py-4">Status & Admin Note</th>
                  <th className="px-6 py-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-normal">
                {filtered.map((p) => {
                  const isPendingVerification = p.status === 'pending_verification';
                  const isPaid = p.status === 'paid';
                  const isRejected = p.status === 'rejected';

                  return (
                    <tr key={p._id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition">
                      <td className="px-6 py-4">
                        <div className="font-mono font-semibold text-slate-900 dark:text-white">
                          {p.merchantTradeNo}
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          {new Date(p.createdAt).toLocaleString()}
                        </div>
                      </td>

                      <td className="px-6 py-4">
                        <div className="font-medium text-slate-900 dark:text-white">
                          {p.userId?.firstName || p.userId?.username || 'User'}
                        </div>
                        <div className="text-xs font-mono text-slate-400">ID: {p.telegramId}</div>
                      </td>

                      <td className="px-6 py-4">
                        <span className="text-base font-bold text-emerald-600 dark:text-emerald-400 font-mono">
                          ${Number(p.amountUSDT).toFixed(2)} USDT
                        </span>
                      </td>

                      <td className="px-6 py-4">
                        {p.transactionId ? (
                          <div>
                            <span className="font-mono text-xs px-2.5 py-1 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 rounded-lg border border-indigo-200/50 dark:border-indigo-800/50 block w-fit">
                              {p.transactionId}
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400 italic">Awaiting submission</span>
                        )}
                      </td>

                      <td className="px-6 py-4">
                        <div>
                          {isPendingVerification && (
                            <span className="inline-flex items-center text-xs font-semibold px-2.5 py-1 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 rounded-full border border-amber-200/60">
                              <Clock className="w-3 h-3 mr-1" />
                              Pending Verification
                            </span>
                          )}
                          {isPaid && (
                            <span className="inline-flex items-center text-xs font-semibold px-2.5 py-1 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 rounded-full border border-emerald-200/60">
                              <CheckCircle className="w-3 h-3 mr-1" />
                              Approved
                            </span>
                          )}
                          {isRejected && (
                            <span className="inline-flex items-center text-xs font-semibold px-2.5 py-1 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 rounded-full border border-rose-200/60">
                              <XCircle className="w-3 h-3 mr-1" />
                              Rejected
                            </span>
                          )}
                          {!isPendingVerification && !isPaid && !isRejected && (
                            <span className="text-xs font-semibold px-2.5 py-1 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 rounded-full">
                              {p.status}
                            </span>
                          )}
                        </div>

                        {p.adminNote && (
                          <div className="text-xs text-slate-400 mt-1.5 flex items-center">
                            <MessageSquare className="w-3 h-3 mr-1 text-slate-400 shrink-0" />
                            <span className="truncate max-w-[200px]" title={p.adminNote}>
                              {p.adminNote}
                            </span>
                          </div>
                        )}
                      </td>

                      <td className="px-6 py-4 text-right">
                        {p.status !== 'paid' ? (
                          <div className="flex items-center justify-end space-x-2">
                            <button
                              disabled={actionLoading === p._id}
                              onClick={() => openApproveModal(p)}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold transition disabled:opacity-50 inline-flex items-center"
                            >
                              <Check className="w-3 h-3 mr-1" />
                              Approve
                            </button>
                            {p.status !== 'rejected' && (
                              <button
                                disabled={actionLoading === p._id}
                                onClick={() => openRejectModal(p)}
                                className="px-3 py-1.5 border border-rose-200 dark:border-rose-900/50 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg text-xs font-semibold transition disabled:opacity-50 inline-flex items-center"
                              >
                                <X className="w-3 h-3 mr-1" />
                                Reject
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400 font-medium">Verified & Credited</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Approve Modal */}
      <Modal
        isOpen={approveModalOpen}
        onClose={() => setApproveModalOpen(false)}
        title={`Approve Deposit: $${Number(selectedPayment?.amountUSDT || 0).toFixed(2)} USDT`}
        footer={
          <>
            <button
              onClick={() => setApproveModalOpen(false)}
              className="px-4 py-2 text-sm font-semibold rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              Cancel
            </button>
            <button
              onClick={confirmApprove}
              disabled={actionLoading === selectedPayment?._id}
              className="px-4 py-2 text-sm font-semibold rounded-xl text-white bg-emerald-600 hover:bg-emerald-700 transition"
            >
              {actionLoading === selectedPayment?._id ? 'Crediting...' : 'Confirm Approval & Credit Balance'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            This will immediately credit <strong className="text-emerald-600">${Number(selectedPayment?.amountUSDT || 0).toFixed(2)} USDT</strong> to user <strong>{selectedPayment?.userId?.firstName || selectedPayment?.telegramId}</strong>'s balance and send them an instant Telegram notification.
          </p>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
              Admin Comment / Verification Reference (Saved to History)
            </label>
            <input
              type="text"
              value={approvalNote}
              onChange={(e) => setApprovalNote(e.target.value)}
              placeholder="e.g. Verified transfer on Binance app #849102"
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 text-slate-900 dark:text-white"
            />
          </div>
        </div>
      </Modal>

      {/* Reject Modal */}
      <Modal
        isOpen={rejectModalOpen}
        onClose={() => setRejectModalOpen(false)}
        title="Reject Deposit Request"
        footer={
          <>
            <button
              onClick={() => setRejectModalOpen(false)}
              className="px-4 py-2 text-sm font-semibold rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              Cancel
            </button>
            <button
              onClick={confirmReject}
              disabled={actionLoading === selectedPayment?._id}
              className="px-4 py-2 text-sm font-semibold rounded-xl text-white bg-rose-600 hover:bg-rose-700 transition"
            >
              {actionLoading === selectedPayment?._id ? 'Rejecting...' : 'Confirm Rejection'}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Please provide a reason. This comment will be stored in account history and sent to the user on Telegram:
          </p>
          <div>
            <textarea
              rows={3}
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="e.g. Transaction ID was not found on Binance or amount did not match."
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-rose-500 text-slate-900 dark:text-white"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
};
