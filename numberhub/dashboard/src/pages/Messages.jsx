import React, { useEffect, useState } from 'react';
import { messageApi } from '../services/api';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { Modal } from '../components/Modal';
import { Pagination } from '../components/Pagination';
import { MessageSquare, Search, Eye, ShieldAlert, Clock, RefreshCw } from 'lucide-react';

const extractOtpCode = (text) => {
  if (!text) return null;
  const direct = text.match(/\b(\d{4,8})\b/);
  if (direct) return direct[1];
  const spaced = text.match(/\b((?:\d[\s,\-.]+){3,7}\d)\b/);
  if (spaced) {
    const digits = spaced[1].replace(/\D/g, '');
    if (digits.length >= 4 && digits.length <= 8) return digits;
  }
  return null;
};

export const Messages = () => {
  const [messages, setMessages] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [viewModalOpen, setViewModalOpen] = useState(false);
  const [selectedMessage, setSelectedMessage] = useState(null);

  const fetchMessages = async () => {
    try {
      setLoading(true);
      const res = await messageApi.getMessages({ page, limit: 15, search });
      if (res.data?.success) {
        setMessages(res.data.messages);
        setPagination(res.data.pagination);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMessages();
  }, [page]);

  const handleSearch = (e) => {
    e.preventDefault();
    setPage(1);
    fetchMessages();
  };

  const openViewModal = (msg) => {
    setSelectedMessage(msg);
    setViewModalOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="sm:flex sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Inbound SMS Messages
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Real-time feed of authorized incoming notifications received across leased numbers.
          </p>
        </div>
        <button
          onClick={fetchMessages}
          className="mt-3 sm:mt-0 inline-flex items-center px-3.5 py-2 rounded-xl text-sm font-semibold border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
        >
          <RefreshCw className="w-4 h-4 mr-2" />
          Refresh
        </button>
      </div>

      {/* Search */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
        <form onSubmit={handleSearch} className="flex gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by sender, recipient number, or message text..."
              className="w-full pl-10 pr-4 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white font-mono"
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

      {/* Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        {loading ? (
          <LoadingSpinner text="Fetching SMS stream..." />
        ) : messages.length === 0 ? (
          <div className="p-12 text-center text-slate-400">
            <MessageSquare className="w-10 h-10 mx-auto mb-3 opacity-50" />
            <h4 className="font-semibold text-slate-700 dark:text-slate-300">No messages found</h4>
            <p className="text-xs mt-1">Inbound messages will populate when authorized SMS arrive.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wider font-semibold border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-6 py-3.5">Recipient (To)</th>
                  <th className="px-6 py-3.5">OTP Code</th>
                  <th className="px-6 py-3.5">Sender (From)</th>
                  <th className="px-6 py-3.5">Message Snippet</th>
                  <th className="px-6 py-3.5">Telegram User</th>
                  <th className="px-6 py-3.5">Received At</th>
                  <th className="px-6 py-3.5 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {messages.map((m) => (
                  <tr key={m._id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition">
                    <td className="px-6 py-4 font-mono font-bold text-slate-900 dark:text-white">
                      {m.to}
                    </td>
                    <td className="px-6 py-4">
                      {(m.otpCode || extractOtpCode(m.body)) ? (
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-mono text-xs font-bold">
                          {m.otpCode || extractOtpCode(m.body)}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-6 py-4 font-semibold text-slate-700 dark:text-slate-300">
                      {m.from}
                    </td>
                    <td className="px-6 py-4 font-mono text-xs text-slate-600 dark:text-slate-300 max-w-xs truncate">
                      {m.body}
                    </td>
                    <td className="px-6 py-4 text-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {m.assignmentId?.userId?.username
                          ? `@${m.assignmentId.userId.username}`
                          : m.assignmentId?.userId?.firstName || 'User'}
                      </span>
                      <span className="block text-slate-400 font-mono text-[11px]">
                        ID: {m.assignmentId?.userId?.telegramId}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-xs text-slate-400">
                      {new Date(m.receivedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button
                        onClick={() => openViewModal(m)}
                        className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 rounded-lg transition"
                        title="View Full Message"
                      >
                        <Eye className="w-4 h-4" />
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

      {/* View Message Modal */}
      <Modal
        isOpen={viewModalOpen}
        onClose={() => setViewModalOpen(false)}
        title="SMS Message Inspector"
        footer={
          <button
            onClick={() => setViewModalOpen(false)}
            className="px-4 py-2 text-sm font-semibold rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 transition"
          >
            Close
          </button>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 dark:bg-slate-800/60 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
            <div>
              <span className="text-slate-400 block font-medium">To (Authorized Number)</span>
              <span className="font-mono font-bold text-slate-900 dark:text-white">
                {selectedMessage?.to}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block font-medium">Sender</span>
              <span className="font-bold text-slate-900 dark:text-white">
                {selectedMessage?.from}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block font-medium">Received At</span>
              <span className="text-slate-700 dark:text-slate-300">
                {selectedMessage?.receivedAt ? new Date(selectedMessage.receivedAt).toLocaleString() : 'N/A'}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block font-medium">Provider Message ID</span>
              <span className="font-mono text-slate-700 dark:text-slate-300 truncate block">
                {selectedMessage?.providerMessageId || 'N/A'}
              </span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
              Message Content
            </label>
            <div className="p-4 bg-slate-100 dark:bg-slate-800/80 rounded-xl font-mono text-xs text-slate-900 dark:text-slate-100 whitespace-pre-wrap break-words border border-slate-200 dark:border-slate-700">
              {selectedMessage?.body}
            </div>
          </div>

          <div className="flex items-center space-x-2 text-[11px] text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 p-2.5 rounded-lg border border-amber-500/20">
            <Clock className="w-4 h-4 shrink-0" />
            <span>
              Subject to retention policy. Scheduled for automatic deletion on{' '}
              {selectedMessage?.retentionExpiresAt
                ? new Date(selectedMessage.retentionExpiresAt).toLocaleDateString()
                : 'retention window'}
              .
            </span>
          </div>
        </div>
      </Modal>
    </div>
  );
};
