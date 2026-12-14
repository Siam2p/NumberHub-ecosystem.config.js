import React, { useEffect, useState } from 'react';
import { adminApi, authApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { Badge } from '../components/Badge';
import { Pagination } from '../components/Pagination';
import {
  Settings as SettingsIcon,
  Bot,
  Radio,
  Clock,
  Shield,
  FileText,
  User,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
} from 'lucide-react';

export const Settings = () => {
  const { admin } = useAuth();
  const [settings, setSettings] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditPagination, setAuditPagination] = useState(null);
  const [auditPage, setAuditPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [credForm, setCredForm] = useState({
    newEmail: admin?.email || '',
    newName: admin?.name || '',
    currentPassword: '',
    newPassword: '',
  });
  const [credSaving, setCredSaving] = useState(false);
  const [credMsg, setCredMsg] = useState({ type: '', text: '' });
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);

  const handleUpdateCredentials = async (e) => {
    e.preventDefault();
    if (credSaving) return;
    setCredSaving(true);
    setCredMsg({ type: '', text: '' });
    try {
      const payload = {
        currentPassword: credForm.currentPassword,
        newEmail: credForm.newEmail.trim() || undefined,
        newName: credForm.newName.trim() || undefined,
        newPassword: credForm.newPassword || undefined,
      };
      const res = await authApi.updateCredentials(payload);
      if (res.data?.success) {
        if (res.data.token) localStorage.setItem('numberhub_token', res.data.token);
        if (res.data.admin) localStorage.setItem('numberhub_admin', JSON.stringify(res.data.admin));
        setCredForm((prev) => ({ ...prev, currentPassword: '', newPassword: '' }));
        setCredMsg({ type: 'success', text: res.data.message || 'Credentials updated.' });
      }
    } catch (err) {
      setCredMsg({
        type: 'error',
        text: err.response?.data?.message || 'Failed to update credentials.',
      });
    } finally {
      setCredSaving(false);
    }
  };

  const fetchSettingsAndLogs = async () => {
    try {
      setLoading(true);
      const [settingsRes, logsRes] = await Promise.all([
        adminApi.getSettings(),
        adminApi.getAuditLogs({ page: auditPage, limit: 10 }),
      ]);

      if (settingsRes.data?.success) {
        setSettings(settingsRes.data.settings);
      }
      if (logsRes.data?.success) {
        setAuditLogs(logsRes.data.logs);
        setAuditPagination(logsRes.data.pagination);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSettingsAndLogs();
  }, [auditPage]);

  if (loading) {
    return <LoadingSpinner text="Loading system settings & audit logs..." />;
  }

  const { bot, retention, environment } = settings || {};

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          System Settings & Audit Log
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Inspect operational subsystems, data retention windows, and administrative action logs.
        </p>
      </div>

      {/* Subsystem Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Telegram Bot Card */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm">
          <div className="flex items-center space-x-3 mb-4">
            <div className="p-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Telegram Bot
              </h3>
              <p className="text-xs text-slate-400">Telegraf polling state</p>
            </div>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-500">BOT_TOKEN:</span>
              <span className={bot?.configured ? 'text-emerald-600 font-semibold' : 'text-amber-500 font-semibold'}>
                {bot?.configured ? 'Configured' : 'Needs Token in .env'}
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-500">Polling Engine:</span>
              <span className="font-semibold text-slate-900 dark:text-white">
                {bot?.running ? 'Running' : 'Offline / Standby'}
              </span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-slate-500">Keyboard Controls:</span>
              <span className="text-indigo-600 font-semibold">6 Interactive Commands</span>
            </div>
          </div>
        </div>

        {/* Data Retention & Security */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm">
          <div className="flex items-center space-x-3 mb-4">
            <div className="p-2.5 rounded-xl bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Retention & Security
              </h3>
              <p className="text-xs text-slate-400">Privacy & compliance</p>
            </div>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-500">SMS Retention Window:</span>
              <span className="font-semibold text-slate-900 dark:text-white">
                {retention?.days || 7} Days (Auto Purge)
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-500">Environment:</span>
              <span className="uppercase font-mono font-semibold text-indigo-600">
                {environment || 'development'}
              </span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-slate-500">Admin Account:</span>
              <span className="font-semibold text-slate-900 dark:text-white truncate max-w-[140px]">
                {admin?.email}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Admin Login Credentials Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm">
        <div className="flex items-center space-x-3 mb-4">
          <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400">
            <User className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Admin Login &amp; Password
            </h3>
            <p className="text-xs text-slate-400">
              Update your admin panel email, display name, or password
            </p>
          </div>
        </div>

        <form onSubmit={handleUpdateCredentials} className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Admin Email
            </label>
            <input
              type="email"
              value={credForm.newEmail}
              onChange={(e) => setCredForm({ ...credForm, newEmail: e.target.value })}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Display Name
            </label>
            <input
              type="text"
              value={credForm.newName}
              onChange={(e) => setCredForm({ ...credForm, newName: e.target.value })}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
              Current Password (Required)
            </label>
            <div className="relative">
              <input
                type={showCurrentPw ? 'text' : 'password'}
                required
                value={credForm.currentPassword}
                onChange={(e) => setCredForm({ ...credForm, currentPassword: e.target.value })}
                placeholder="Enter current password"
                className="w-full pl-3 pr-10 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={() => setShowCurrentPw((v) => !v)}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                tabIndex={-1}
                aria-label={showCurrentPw ? 'Hide current password' : 'Show current password'}
              >
                {showCurrentPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
              New Password (Optional)
            </label>
            <div className="relative">
              <input
                type={showNewPw ? 'text' : 'password'}
                minLength={6}
                value={credForm.newPassword}
                onChange={(e) => setCredForm({ ...credForm, newPassword: e.target.value })}
                placeholder="Leave blank to keep current"
                className="w-full pl-3 pr-10 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={() => setShowNewPw((v) => !v)}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                tabIndex={-1}
                aria-label={showNewPw ? 'Hide new password' : 'Show new password'}
              >
                {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-1">
            {credMsg.text ? (
              <p className={`text-xs font-semibold flex items-center gap-1.5 ${credMsg.type === 'success' ? 'text-emerald-600' : 'text-rose-500'}`}>
                {credMsg.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                {credMsg.text}
              </p>
            ) : <span />}
            <button
              type="submit"
              disabled={credSaving}
              className="px-4 py-2 rounded-xl text-sm font-semibold bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50 transition"
            >
              {credSaving ? 'Updating...' : 'Update Login Credentials'}
            </button>
          </div>
        </form>
      </div>

      {/* Audit Log Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        <div className="p-6 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center">
              <FileText className="w-5 h-5 mr-2 text-indigo-600" />
              Administrative Audit Trail
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Immutable security log recording all administrative modifications and access events.
            </p>
          </div>
        </div>

        {auditLogs.length === 0 ? (
          <div className="p-8 text-center text-slate-400 text-sm">No audit events recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wider font-semibold border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-6 py-3.5">Timestamp</th>
                  <th className="px-6 py-3.5">Actor</th>
                  <th className="px-6 py-3.5">Action</th>
                  <th className="px-6 py-3.5">Target</th>
                  <th className="px-6 py-3.5">IP Address</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono text-xs">
                {auditLogs.map((log) => (
                  <tr key={log._id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition">
                    <td className="px-6 py-3.5 text-slate-500 dark:text-slate-400">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="px-6 py-3.5 text-slate-900 dark:text-slate-200 font-sans font-medium">
                      {log.adminEmail}
                    </td>
                    <td className="px-6 py-3.5">
                      <span className="px-2.5 py-1 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-400 rounded-md font-semibold text-[11px]">
                        {log.action}
                      </span>
                    </td>
                    <td className="px-6 py-3.5 text-slate-600 dark:text-slate-300 font-sans">
                      {log.targetType} {log.targetId ? `(${log.targetId.slice(-6)})` : ''}
                    </td>
                    <td className="px-6 py-3.5 text-slate-400 text-[11px]">
                      {log.ipAddress || '127.0.0.1'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Pagination pagination={auditPagination} onPageChange={(p) => setAuditPage(p)} />
      </div>
    </div>
  );
};
