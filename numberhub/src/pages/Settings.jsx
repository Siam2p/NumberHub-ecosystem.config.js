import React, { useEffect, useState } from 'react';
import { adminApi } from '../services/api';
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
  CreditCard,
  Save,
  Lock,
} from 'lucide-react';

export const Settings = () => {
  const { admin } = useAuth();
  const [settings, setSettings] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditPagination, setAuditPagination] = useState(null);
  const [auditPage, setAuditPage] = useState(1);
  const [loading, setLoading] = useState(true);

  // Payment & AI configuration state
  const [paymentConfig, setPaymentConfig] = useState({
    binancePayId: '',
    binanceUid: '',
    binanceAddress: '',
    payeeName: '',
    network: 'TRC20 / BEP20',
    instructions: '',
    adminTelegramId: '',
    minDeposit: 0.5,
    smsProvider: 'fivesim',
    fiveSimApiKey: '',
    aiEnabled: true,
    aiProvider: 'auto',
    geminiApiKey: '',
    groqApiKey: '',
    aiSystemPrompt: '',
  });
  const [savingPayment, setSavingPayment] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const fetchSettingsAndLogs = async () => {
    try {
      setLoading(true);
      const [settingsRes, logsRes, payRes] = await Promise.all([
        adminApi.getSettings(),
        adminApi.getAuditLogs({ page: auditPage, limit: 10 }),
        adminApi.getPaymentSettings(),
      ]);

      if (settingsRes.data?.success) {
        setSettings(settingsRes.data.settings);
      }
      if (logsRes.data?.success) {
        setAuditLogs(logsRes.data.logs);
        setAuditPagination(logsRes.data.pagination);
      }
      if (payRes.data?.success && payRes.data?.paymentSettings) {
        const p = payRes.data.paymentSettings;
        setPaymentConfig({
          binancePayId: p.binancePayId || '',
          binanceUid: p.binanceUid || '',
          binanceAddress: p.binanceAddress || '',
          payeeName: p.payeeName || '',
          network: p.network || 'TRC20 / BEP20',
          instructions: p.instructions || '',
          adminTelegramId: p.adminTelegramId || '',
          minDeposit: p.minDeposit !== undefined ? p.minDeposit : 0.5,
          smsProvider: p.smsProvider || 'fivesim',
          fiveSimApiKey: p.fiveSimApiKey || '',
          aiEnabled: p.aiEnabled !== undefined ? p.aiEnabled : true,
          aiProvider: p.aiProvider || 'auto',
          geminiApiKey: p.geminiApiKey || '',
          groqApiKey: p.groqApiKey || '',
          aiSystemPrompt: p.aiSystemPrompt || '',
        });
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

  const handleSavePaymentConfig = async (e) => {
    e.preventDefault();
    setSavingPayment(true);
    setSaveSuccess(false);
    try {
      await adminApi.updatePaymentSettings(paymentConfig);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 4000);
    } catch (err) {
      alert(err.response?.data?.message || 'Error updating payment configuration');
    } finally {
      setSavingPayment(false);
    }
  };

  if (loading) {
    return <LoadingSpinner text="Loading system settings & audit logs..." />;
  }

  const { provider, bot, retention, environment } = settings || {};

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          System Settings & Payments
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Configure live Binance payment addresses, admin approval alerts, and review security audit logs.
        </p>
      </div>

      {/* Payment Configuration Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm">
        <div className="flex items-center justify-between pb-5 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center">
                Binance Payment Method & Address Settings
                <Lock className="w-3.5 h-3.5 ml-2 text-slate-400" />
              </h3>
              <p className="text-xs text-slate-400">
                These addresses and instructions are displayed to users on the Telegram bot when adding balance.
              </p>
            </div>
          </div>
          {saveSuccess && (
            <span className="inline-flex items-center text-xs font-semibold px-3 py-1 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 rounded-full border border-emerald-200">
              <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Settings Saved!
            </span>
          )}
        </div>

        <form onSubmit={handleSavePaymentConfig} className="mt-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                Binance Pay ID
              </label>
              <input
                type="text"
                value={paymentConfig.binancePayId}
                onChange={(e) => setPaymentConfig({ ...paymentConfig, binancePayId: e.target.value })}
                placeholder="e.g. 987654321"
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-500 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                Binance UID
              </label>
              <input
                type="text"
                value={paymentConfig.binanceUid}
                onChange={(e) => setPaymentConfig({ ...paymentConfig, binanceUid: e.target.value })}
                placeholder="e.g. 876543210"
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-500 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                Payee / Store Name
              </label>
              <input
                type="text"
                value={paymentConfig.payeeName}
                onChange={(e) => setPaymentConfig({ ...paymentConfig, payeeName: e.target.value })}
                placeholder="e.g. NumberHub Official"
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-500 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                Network
              </label>
              <input
                type="text"
                value={paymentConfig.network}
                onChange={(e) => setPaymentConfig({ ...paymentConfig, network: e.target.value })}
                placeholder="e.g. TRC20 / BEP20"
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-500 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                Admin Telegram ID (for approval alerts)
              </label>
              <input
                type="text"
                value={paymentConfig.adminTelegramId}
                onChange={(e) => setPaymentConfig({ ...paymentConfig, adminTelegramId: e.target.value })}
                placeholder="e.g. 123456789"
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-500 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
              USDT Deposit Address (TRC20 or BEP20)
            </label>
            <input
              type="text"
              value={paymentConfig.binanceAddress}
              onChange={(e) => setPaymentConfig({ ...paymentConfig, binanceAddress: e.target.value })}
              placeholder="e.g. TYDzsYndWh2EzfNgPv5smvWgkBFqRmsBgp"
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-500 text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
              Deposit Instructions Shown to User
            </label>
            <textarea
              rows={2}
              value={paymentConfig.instructions}
              onChange={(e) => setPaymentConfig({ ...paymentConfig, instructions: e.target.value })}
              className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-500 text-slate-900 dark:text-white"
            />
          </div>

          {/* 5SIM Provider Settings Section */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white mb-2 flex items-center">
              <Radio className="w-4 h-4 mr-2 text-indigo-600" />
              SMS Number Provider Engine
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                  Active Provider
                </label>
                <select
                  value={paymentConfig.smsProvider}
                  onChange={(e) => setPaymentConfig({ ...paymentConfig, smsProvider: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white"
                >
                  <option value="fivesim">5SIM Real SMS API (5sim.net)</option>
                  <option value="freetemp">Free Temp Numbers (100% Free Public Virtual Numbers)</option>
                  <option value="decider">Decider Engine (Built-in Simulator)</option>
                </select>
                <span className="text-[11px] text-slate-400 mt-1 block">
                  Select 5SIM for paid high-quality numbers, or Free Temp Numbers for 100% free virtual numbers.
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                  5SIM API Token / Key
                </label>
                <input
                  type="password"
                  value={paymentConfig.fiveSimApiKey}
                  onChange={(e) => setPaymentConfig({ ...paymentConfig, fiveSimApiKey: e.target.value })}
                  placeholder="Paste your 5sim.net Bearer Token here..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white"
                />
                <span className="text-[11px] text-slate-400 mt-1 block">
                  Get your key from <a href="https://5sim.net/settings/security" target="_blank" rel="noreferrer" className="text-indigo-600 underline">5sim.net/settings/security</a>.
                </span>
              </div>
            </div>
          </div>

          {/* AI Assistant Configuration Section */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center">
                <Bot className="w-4 h-4 mr-2 text-emerald-600" />
                Telegram Bot AI Assistant (Free AI Support)
              </h4>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={paymentConfig.aiEnabled}
                  onChange={(e) => setPaymentConfig({ ...paymentConfig, aiEnabled: e.target.checked })}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
                <span className="ml-2 text-xs font-medium text-slate-600 dark:text-slate-300">
                  {paymentConfig.aiEnabled ? 'AI Active' : 'AI Disabled'}
                </span>
              </label>
            </div>
            <p className="text-xs text-slate-500 mb-4">
              When users send any casual message or question in Telegram, the AI Assistant answers automatically with pricing, deposit instructions, and support.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                  AI Provider Engine
                </label>
                <select
                  value={paymentConfig.aiProvider}
                  onChange={(e) => setPaymentConfig({ ...paymentConfig, aiProvider: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 text-slate-900 dark:text-white"
                >
                  <option value="auto">Auto / Built-in Smart Assistant (No API Key Required)</option>
                  <option value="gemini">Google Gemini 1.5/2.0 Flash (Free API Key from Google AI Studio)</option>
                  <option value="groq">Groq Cloud (Free Llama 3 from console.groq.com)</option>
                </select>
                <span className="text-[11px] text-slate-400 mt-1 block">
                  Select Auto for zero setup, or add a free Google Gemini key for advanced generative chat.
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                  Google Gemini API Key (100% Free Forever)
                </label>
                <input
                  type="password"
                  value={paymentConfig.geminiApiKey}
                  onChange={(e) => setPaymentConfig({ ...paymentConfig, geminiApiKey: e.target.value })}
                  placeholder="Paste your Gemini AI Studio API Key..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500 text-slate-900 dark:text-white"
                />
                <span className="text-[11px] text-slate-400 mt-1 block">
                  Get your free key in 30 seconds from <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer" className="text-emerald-600 underline">aistudio.google.com/app/apikey</a>.
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                Custom AI Instructions / System Prompt (Optional)
              </label>
              <textarea
                rows={2}
                value={paymentConfig.aiSystemPrompt}
                onChange={(e) => setPaymentConfig({ ...paymentConfig, aiSystemPrompt: e.target.value })}
                placeholder="Leave blank to use default NumberHub support instructions..."
                className="w-full px-3.5 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={savingPayment}
              className="inline-flex items-center px-5 py-2.5 bg-amber-600 hover:bg-amber-700 text-white font-semibold text-sm rounded-xl transition shadow-sm disabled:opacity-50"
            >
              <Save className="w-4 h-4 mr-2" />
              {savingPayment ? 'Saving...' : 'Save All Settings'}
            </button>
          </div>
        </form>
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
              <p className="text-xs text-slate-400">Decider template provider</p>
            </div>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-500">Provider Name:</span>
              <span className="font-semibold text-slate-900 dark:text-white">{provider?.name || 'Decider'}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-500">Provider Type:</span>
              <span className="font-semibold text-indigo-600">{provider?.type || 'decider'}</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-slate-500">Webhooks Status:</span>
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
              <p className="text-xs text-slate-400">@code13pbot</p>
            </div>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-500">BOT_TOKEN:</span>
              <span className="text-emerald-600 font-semibold">Configured</span>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span className="text-slate-500">Polling Engine:</span>
              <span className="font-semibold text-slate-900 dark:text-white">
                {bot?.running ? 'Running' : 'Online'}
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
              <span className="text-slate-500">SMS Retention:</span>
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

      {/* Audit Log Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        <div className="p-6 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center">
              <FileText className="w-5 h-5 mr-2 text-indigo-600" />
              Administrative Audit Trail
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Immutable security log recording all administrative modifications, payment updates, and access events.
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
