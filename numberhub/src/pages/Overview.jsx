import React, { useEffect, useState } from 'react';
import { adminApi } from '../services/api';
import { StatCard } from '../components/StatCard';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { Badge } from '../components/Badge';
import {
  Users,
  UserCheck,
  PhoneCall,
  PhoneIncoming,
  PhoneOff,
  MessageSquare,
  Activity,
  Calendar,
  AlertCircle,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';

export const Overview = () => {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchDashboard = async () => {
    try {
      setLoading(true);
      setError('');
      const res = await adminApi.getDashboard();
      if (res.data?.success) {
        setData(res.data);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to fetch dashboard metrics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, []);

  if (loading) {
    return <LoadingSpinner text="Loading dashboard metrics..." />;
  }

  if (error) {
    return (
      <div className="p-6 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 rounded-2xl flex items-center space-x-3 text-rose-700 dark:text-rose-400">
        <AlertCircle className="w-6 h-6 shrink-0" />
        <div>
          <h4 className="font-semibold">Unable to load dashboard</h4>
          <p className="text-sm mt-0.5">{error}</p>
          <button
            onClick={fetchDashboard}
            className="mt-3 text-xs font-semibold px-3 py-1 bg-rose-600 text-white rounded-lg hover:bg-rose-700 transition"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const { stats, chartData, recentActivity } = data || {};

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          Platform Overview
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Real-time metrics, authorized inventory status, and inbound SMS activity.
        </p>
      </div>

      {/* 6 Key Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatCard
          title="Total Users"
          value={stats?.totalUsers || 0}
          icon={Users}
          subtitle="Registered on Telegram"
        />
        <StatCard
          title="Active Users"
          value={stats?.activeUsers || 0}
          icon={UserCheck}
          subtitle="Non-blocked accounts"
        />
        <StatCard
          title="Authorized Fleet"
          value={stats?.totalNumbers || 0}
          icon={PhoneCall}
          subtitle="Total verified numbers"
        />
        <StatCard
          title="Available Pool"
          value={stats?.availableNumbers || 0}
          icon={PhoneIncoming}
          subtitle="Ready for assignment"
        />
        <StatCard
          title="Assigned Now"
          value={stats?.assignedNumbers || 0}
          icon={PhoneOff}
          subtitle="In active user rentals"
        />
        <StatCard
          title="Today's Messages"
          value={stats?.todayMessages || 0}
          icon={MessageSquare}
          subtitle="Inbound verified SMS"
        />
      </div>

      {/* 7-Day Trend Chart */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              Activity Trends (Last 7 Days)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Daily comparison of number allocations and incoming SMS deliveries
            </p>
          </div>
          <div className="flex items-center space-x-4 text-xs font-semibold">
            <span className="flex items-center text-indigo-600 dark:text-indigo-400">
              <span className="w-3 h-3 rounded-sm bg-indigo-600 mr-1.5 inline-block" />
              Assignments
            </span>
            <span className="flex items-center text-emerald-600 dark:text-emerald-400">
              <span className="w-3 h-3 rounded-sm bg-emerald-500 mr-1.5 inline-block" />
              Messages
            </span>
          </div>
        </div>

        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
              <defs>
                <linearGradient id="colorAssignments" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#6366f1" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#6366f1" stopOpacity={0.0} />
                </linearGradient>
                <linearGradient id="colorMessages" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
              <XAxis dataKey="day" tick={{ fontSize: 12, fill: '#94a3b8' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#94a3b8' }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0f172a',
                  border: '1px solid #334155',
                  borderRadius: '12px',
                  color: '#fff',
                  fontSize: '12px',
                }}
              />
              <Area
                type="monotone"
                dataKey="assignments"
                stroke="#6366f1"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#colorAssignments)"
                name="Assignments"
              />
              <Area
                type="monotone"
                dataKey="messages"
                stroke="#10b981"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#colorMessages)"
                name="Messages"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Recent Activity Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Assignments */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center">
              <Activity className="w-4 h-4 mr-2 text-indigo-600" />
              Recent Assignments
            </h3>
            <span className="text-xs text-slate-400">Latest 5</span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {(!recentActivity?.assignments || recentActivity.assignments.length === 0) && (
              <p className="text-xs text-slate-400 py-6 text-center">No assignments recorded yet.</p>
            )}
            {recentActivity?.assignments?.map((a) => (
              <div key={a._id} className="py-3 flex items-center justify-between">
                <div>
                  <div className="font-semibold text-sm text-slate-900 dark:text-white">
                    {a.phoneNumberId?.number || 'Unknown Number'}
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    User: {a.userId?.username ? `@${a.userId.username}` : a.userId?.firstName || 'N/A'} (ID: {a.userId?.telegramId})
                  </div>
                </div>
                <div className="text-right">
                  <Badge status={a.status} />
                  <div className="text-[11px] text-slate-400 mt-1">
                    {new Date(a.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Recent Messages */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center">
              <MessageSquare className="w-4 h-4 mr-2 text-emerald-500" />
              Recent Inbound Messages
            </h3>
            <span className="text-xs text-slate-400">Latest 5</span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {(!recentActivity?.messages || recentActivity.messages.length === 0) && (
              <p className="text-xs text-slate-400 py-6 text-center">No inbound messages received yet.</p>
            )}
            {recentActivity?.messages?.map((m) => (
              <div key={m._id} className="py-3">
                <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    From: {m.from} → {m.to}
                  </span>
                  <span>
                    {new Date(m.receivedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 p-2.5 rounded-lg font-mono text-xs truncate">
                  {m.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
