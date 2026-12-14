import React from 'react';

export const Badge = ({ status = '', text, variant }) => {
  const normalized = (variant || status).toLowerCase();

  const styles = {
    available: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
    active: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
    approved: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
    pending: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
    rejected: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20',
    assigned: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20',
    suspended: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
    maintenance: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
    whatsapp_active: 'bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/20',
    otp_used: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20',
    shown_used: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20',
    released: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20',
    expired: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20',
    blocked: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20',
    admin: 'bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20',
    superadmin: 'bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-400 border-fuchsia-500/20',
    user: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20',
  };

  const styleClass = styles[normalized] || 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20';

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${styleClass}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current mr-1.5 opacity-80" />
      {text || status}
    </span>
  );
};
