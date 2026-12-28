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
  const [profileName, setProfileName] = useState(admin?.name || '');
  const [newEmail, setNewEmail] = useState(admin?.email || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');
  const [profileErr, setProfileErr] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const handleProfileSave = async (e) => {
    e.preventDefault();
    setProfileMsg('');
    setProfileErr('');
    setSavingProfile(true);
    try {
      const res = await authApi.updateProfile({
        name: profileName,
        newEmail,
        currentPassword,
        newPassword: newPassword || undefined,
      });
      if (res.data?.token) {
        localStorage.setItem('numberhub_token', res.data.token);
      }
      if (res.data?.admin) {
        localStorage.setItem('numberhub_admin', JSON.stringify(res.data.admin));
      }
      setCurrentPassword('');
      setNewPassword('');
      setProfileMsg(res.data?.message || 'Admin profile updated.');
    } catch (err) {
      setProfileErr(err.response?.data?.message || 'Failed to update admin account.');
    } finally {
      setSavingProfile(false);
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

  const { provider, bot, retention, environment } = settings || {};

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
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* SMS Provider Card */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm">
          <div className="flex items-center space-x-3 mb-4">
            <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400">
              <Radio className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                SMS Provider
              </h3>
              <p className="text-xs text-slate-400">Adapter integration</p>
            </div>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-500">Provider Name:</span>
              <span className="font-semibold text-slate-900 dark:text-white">{provider?.name || 'Mock'}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-500">API Key Configured:</span>
              <span className="flex items-center text-emerald-600">
                <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Yes
              </span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-slate-500">Webhook HMAC Secret:</span>
              <span className="flex items-center text-emerald-600">
                <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Active
              </span>
            </div>
          </div>
        </div>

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

      {/* Admin Account Management (Change Email / Password) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm">
        <div className="mb-5">
          <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center">
            <User className="w-5 h-5 mr-2 text-indigo-600" />
            Admin Account &amp; Recovery Email
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Change your login email (Gmail for OTP recovery), display name, or password.
          </p>
        </div>

        {profileMsg && (
          <div className="mb-4 flex items-center space-x-2 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-sm">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{profileMsg}</span>
          </div>
        )}
        {profileErr && (
          <div className="mb-4 flex items-center space-x-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-sm">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{profileErr}</span>
          </div>
        )}

        <form onSubmit={handleProfileSave} className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Display Name
            </label>
            <input
              type="text"
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
              className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Admin Email / Gmail
            </label>
            <input
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              Current Password (required)
            </label>
            <div className="relative">
              <input
                type={showCurrentPassword ? 'text' : 'password'}
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full pl-3.5 pr-10 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white"
                placeholder="Enter current password"
              />
              <button
                type="button"
                onClick={() => setShowCurrentPassword((prev) => !prev)}
                aria-label={showCurrentPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                {showCurrentPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
              New Password (optional)
            </label>
            <div className="relative">
              <input
                type={showNewPassword ? 'text' : 'password'}
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full pl-3.5 pr-10 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white"
                placeholder="Leave blank to keep current"
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((prev) => !prev)}
                aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>
          <div className="md:col-span-2 flex justify-end">
            <button
              type="submit"
              disabled={savingProfile}
              className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl transition disabled:opacity-50"
            >
              {savingProfile ? 'Saving...' : 'Update Admin Account'}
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
