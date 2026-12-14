import React, { useEffect, useState } from 'react';
import { numberApi, adminApi, countryApi } from '../services/api';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { Badge } from '../components/Badge';
import { Modal } from '../components/Modal';
import { Pagination } from '../components/Pagination';
import { PhoneCall, Search, RefreshCw, Plus, Filter, AlertCircle, CheckCircle } from 'lucide-react';

export const Numbers = () => {
  const [numbers, setNumbers] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [countries, setCountries] = useState([]);

  // Sync state
  const [syncing, setSyncing] = useState(false);
  const [syncSuccess, setSyncSuccess] = useState('');

  // Add Number Modal state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [newNumberData, setNewNumberData] = useState({
    number: '',
    countryId: '',
    provider: 'mock',
  });

  const fetchNumbers = async () => {
    try {
      setLoading(true);
      const res = await numberApi.getNumbers({
        page,
        limit: 15,
        search,
        status: statusFilter || undefined,
      });
      if (res.data?.success) {
        setNumbers(res.data.numbers);
        setPagination(res.data.pagination);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const fetchCountriesList = async () => {
    try {
      const res = await countryApi.getCountries();
      if (res.data?.success) {
        setCountries(res.data.countries);
        if (res.data.countries.length > 0) {
          setNewNumberData((prev) => ({ ...prev, countryId: res.data.countries[0]._id }));
        }
      }
    } catch (e) {
      // Ignore
    }
  };

  useEffect(() => {
    fetchCountriesList();
  }, []);

  useEffect(() => {
    fetchNumbers();
  }, [page, statusFilter]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    fetchNumbers();
  };

  const handleSync = async () => {
    setSyncing(true);
    setSyncSuccess('');
    try {
      const res = await adminApi.syncNumbers();
      if (res.data?.success) {
        setSyncSuccess(res.data.message || 'Inventory synchronized successfully.');
        fetchNumbers();
        setTimeout(() => setSyncSuccess(''), 4000);
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Sync failed');
    } finally {
      setSyncing(false);
    }
  };

  const handleAddNumber = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await numberApi.createNumber(newNumberData);
      setAddModalOpen(false);
      setNewNumberData({ number: '', countryId: countries[0]?._id || '', provider: 'mock' });
      fetchNumbers();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to add number');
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
            Phone Number Fleet
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Manage authorized leased inventory, synchronize provider stocks, and inspect assignments.
          </p>
        </div>

        <div className="mt-4 sm:mt-0 flex space-x-3">
          <button
            onClick={handleSync}
            disabled={syncing}
            className="inline-flex items-center px-4 py-2 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 mr-2 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing...' : 'Sync Provider'}
          </button>
          <button
            onClick={() => setAddModalOpen(true)}
            className="inline-flex items-center px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm rounded-xl shadow-sm transition"
          >
            <Plus className="w-4 h-4 mr-2" />
            Add Number
          </button>
        </div>
      </div>

      {syncSuccess && (
        <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl flex items-center space-x-2 text-emerald-700 dark:text-emerald-300 text-sm">
          <CheckCircle className="w-5 h-5 shrink-0" />
          <span>{syncSuccess}</span>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex flex-col sm:flex-row gap-3">
        <form onSubmit={handleSearchSubmit} className="flex-1 relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search phone number (e.g. +1202555)..."
            className="w-full pl-10 pr-4 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white font-mono"
          />
        </form>

        <div className="flex items-center space-x-2">
          <Filter className="w-4 h-4 text-slate-400" />
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white"
          >
            <option value="">All Statuses</option>
            <option value="available">Available Only</option>
            <option value="assigned">Assigned Only</option>
            <option value="suspended">Suspended Only</option>
          </select>
        </div>
      </div>

      {/* Numbers Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        {loading ? (
          <LoadingSpinner text="Loading phone inventory..." />
        ) : numbers.length === 0 ? (
          <div className="p-12 text-center text-slate-400">
            <PhoneCall className="w-10 h-10 mx-auto mb-3 opacity-50" />
            <h4 className="font-semibold text-slate-700 dark:text-slate-300">No numbers found</h4>
            <p className="text-xs mt-1">Try resetting your search filter or click Sync Provider above.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wider font-semibold border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-6 py-3.5">Phone Number</th>
                  <th className="px-6 py-3.5">Country</th>
                  <th className="px-6 py-3.5">Provider</th>
                  <th className="px-6 py-3.5">Status</th>
                  <th className="px-6 py-3.5">Capabilities</th>
                  <th className="px-6 py-3.5 text-right">Added On</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {numbers.map((n) => (
                  <tr key={n._id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition">
                    <td className="px-6 py-4 font-mono font-bold text-slate-900 dark:text-white">
                      {n.number}
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center space-x-2">
                        <span className="text-lg">{n.countryId?.flag || '🏳️'}</span>
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {n.countryId?.name || 'N/A'}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-xs font-mono text-slate-500 dark:text-slate-400">
                      {n.provider}
                    </td>
                    <td className="px-6 py-4">
                      <Badge status={n.status} />
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex space-x-1">
                        {n.capabilities?.map((cap) => (
                          <span
                            key={cap}
                            className="px-2 py-0.5 bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-600 dark:text-slate-300 rounded"
                          >
                            {cap.toUpperCase()}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-xs text-slate-400 text-right">
                      {new Date(n.createdAt).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Pagination pagination={pagination} onPageChange={(p) => setPage(p)} />
      </div>

      {/* Add Number Modal */}
      <Modal
        isOpen={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        title="Add Authorized Number to Fleet"
        footer={
          <>
            <button
              onClick={() => setAddModalOpen(false)}
              className="px-4 py-2 text-sm font-semibold rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              Cancel
            </button>
            <button
              onClick={handleAddNumber}
              disabled={submitting}
              className="px-4 py-2 text-sm font-semibold rounded-xl text-white bg-indigo-600 hover:bg-indigo-700 transition"
            >
              {submitting ? 'Adding...' : 'Add to Fleet'}
            </button>
          </>
        }
      >
        <form onSubmit={handleAddNumber} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
              Phone Number (E.164 format)
            </label>
            <input
              type="text"
              required
              placeholder="+12025550199"
              value={newNumberData.number}
              onChange={(e) => setNewNumberData({ ...newNumberData, number: e.target.value })}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
              Country
            </label>
            <select
              value={newNumberData.countryId}
              onChange={(e) => setNewNumberData({ ...newNumberData, countryId: e.target.value })}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white"
            >
              {countries.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.flag} {c.name} ({c.dialCode})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
              Provider Adapter
            </label>
            <input
              type="text"
              value={newNumberData.provider}
              onChange={(e) => setNewNumberData({ ...newNumberData, provider: e.target.value })}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
};
