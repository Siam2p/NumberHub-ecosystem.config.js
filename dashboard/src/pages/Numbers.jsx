import React, { useEffect, useState, useRef } from 'react';
import { numberApi, adminApi, countryApi } from '../services/api';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { Badge } from '../components/Badge';
import { Modal } from '../components/Modal';
import { Pagination } from '../components/Pagination';
import {
  PhoneCall,
  Search,
  RefreshCw,
  Plus,
  Filter,
  CheckCircle,
  Upload,
  Trash2,
  FileText,
  AlertCircle,
  ShieldCheck,
} from 'lucide-react';

export const Numbers = () => {
  const [numbers, setNumbers] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [countryFilter, setCountryFilter] = useState('');
  const [page, setPage] = useState(1);
  const [countries, setCountries] = useState([]);

  // Multi-select state
  const [selectedIds, setSelectedIds] = useState([]);
  const [deleting, setDeleting] = useState(false);

  // Sync & toast state
  const [syncing, setSyncing] = useState(false);
  const [banner, setBanner] = useState(null); // { type: 'success'|'error', text }

  // Add Single Number Modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [newNumberData, setNewNumberData] = useState({
    number: '',
    countryId: '',
    provider: 'iprn-elite',
  });

  // Bulk Upload (.txt) Modal
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadCountryId, setUploadCountryId] = useState(''); // '' = auto-detect by dial code
  const [uploadProvider, setUploadProvider] = useState('iprn-elite');
  const [uploadText, setUploadText] = useState('');
  const [uploadFileName, setUploadFileName] = useState('');
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef(null);

  // WhatsApp Checker Modal state
  const [waModalOpen, setWaModalOpen] = useState(false);
  const [waState, setWaState] = useState({
    status: 'disconnected',
    qrDataUrl: null,
    pairingCode: null,
    phone: null,
    lastError: null,
  });
  const [waPhoneInput, setWaPhoneInput] = useState('');
  const [waPairingLoading, setWaPairingLoading] = useState(false);
  const [waChecking, setWaChecking] = useState(false);
  const [waResultMsg, setWaResultMsg] = useState('');

  const fetchWhatsAppStatus = async () => {
    try {
      const res = await numberApi.getWhatsAppStatus();
      if (res.data?.success) setWaState(res.data);
    } catch {}
  };

  useEffect(() => {
    if (!waModalOpen) return;
    fetchWhatsAppStatus();
    const timer = setInterval(fetchWhatsAppStatus, 2500);
    return () => clearInterval(timer);
  }, [waModalOpen]);

  const handleConnectWhatsApp = async () => {
    setWaResultMsg('');
    try {
      const res = await numberApi.connectWhatsApp();
      if (res.data?.success) setWaState(res.data);
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to connect WhatsApp');
    }
  };

  const handleRequestPairingCode = async (e) => {
    e.preventDefault();
    if (waPairingLoading || !waPhoneInput.trim()) return;
    setWaPairingLoading(true);
    setWaResultMsg('');
    try {
      const res = await numberApi.requestWhatsAppPairingCode(waPhoneInput.trim());
      if (res.data?.success) setWaState(res.data);
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to generate pairing code');
    } finally {
      setWaPairingLoading(false);
    }
  };

  const handleDisconnectWhatsApp = async () => {
    try {
      const res = await numberApi.disconnectWhatsApp();
      if (res.data?.success) setWaState(res.data);
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to disconnect WhatsApp');
    }
  };

  const handleRunWhatsAppCheck = async () => {
    if (waChecking) return;
    setWaChecking(true);
    setWaResultMsg('');
    try {
      const res = await numberApi.checkWhatsAppNumbers(200, countryFilter || null);
      if (res.data?.success) {
        setWaResultMsg(res.data.message);
        fetchNumbers();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'WhatsApp check failed');
    } finally {
      setWaChecking(false);
    }
  };

  const showNotice = (text, type = 'success') => {
    setBanner({ text, type });
    setTimeout(() => setBanner(null), 5000);
  };

  const fetchNumbers = async () => {
    try {
      setLoading(true);
      const res = await numberApi.getNumbers({
        page,
        limit: 50,
        search: search || undefined,
        status: statusFilter || undefined,
        countryId: countryFilter || undefined,
      });
      if (res.data?.success) {
        setNumbers(res.data.numbers);
        setPagination(res.data.pagination);
        setSelectedIds([]);
      }
    } catch (err) {
      console.error(err);
      showNotice(err.response?.data?.message || 'Failed to load numbers', 'error');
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
          setNewNumberData((prev) => ({ ...prev, countryId: prev.countryId || res.data.countries[0]._id }));
        }
      }
    } catch (e) {}
  };

  useEffect(() => {
    fetchCountriesList();
  }, []);

  useEffect(() => {
    fetchNumbers();
  }, [page, statusFilter, countryFilter]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    fetchNumbers();
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await adminApi.syncNumbers();
      if (res.data?.success) {
        showNotice(res.data.message || 'Inventory synchronized successfully.');
        fetchNumbers();
      }
    } catch (err) {
      showNotice(err.response?.data?.message || 'Sync failed', 'error');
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
      setNewNumberData({ number: '', countryId: countries[0]?._id || '', provider: 'iprn-elite' });
      showNotice('Number added successfully.');
      fetchNumbers();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to add number');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadFileName(file.name);
    try {
      const text = await file.text();
      setUploadText(text);
    } catch (err) {
      alert('Failed to read file.');
    }
  };

  const handleBulkUpload = async (e) => {
    e.preventDefault();
    if (!uploadText.trim()) {
      alert('Please upload a .txt file or paste numbers first.');
      return;
    }
    setUploading(true);
    try {
      const res = await numberApi.bulkUpload({
        rawText: uploadText,
        countryId: uploadCountryId || null,
        provider: uploadProvider || 'iprn-elite',
      });
      if (res.data?.success) {
        showNotice(res.data.message || `Added ${res.data.addedTotal} number(s).`);
        setUploadModalOpen(false);
        setUploadText('');
        setUploadFileName('');
        if (fileInputRef.current) fileInputRef.current.value = '';
        setPage(1);
        fetchNumbers();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Bulk upload failed');
    } finally {
      setUploading(false);
    }
  };

  const toggleSelectOne = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const allVisibleSelected = numbers.length > 0 && numbers.every((n) => selectedIds.includes(n._id));

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(numbers.map((n) => n._id));
    }
  };

  const handleDeleteSingle = async (n) => {
    if (!window.confirm(`Delete ${n.number}?`)) return;
    setDeleting(true);
    try {
      await numberApi.deleteNumber(n._id);
      showNotice(`Deleted ${n.number}.`);
      fetchNumbers();
    } catch (err) {
      showNotice(err.response?.data?.message || 'Delete failed', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleBulkDeleteSelected = async () => {
    if (selectedIds.length === 0) return;
    if (!window.confirm(`Delete ${selectedIds.length} selected number(s)?`)) return;
    setDeleting(true);
    try {
      const res = await numberApi.bulkDelete({ ids: selectedIds });
      showNotice(res.data?.message || `Deleted ${res.data?.deletedCount || 0} number(s).`);
      setSelectedIds([]);
      fetchNumbers();
    } catch (err) {
      showNotice(err.response?.data?.message || 'Bulk delete failed', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteAllInCountry = async () => {
    if (!countryFilter) return;
    const countryObj = countries.find((c) => c._id === countryFilter);
    const label = countryObj ? `${countryObj.flag || ''} ${countryObj.name}` : 'selected country';
    const statusText = statusFilter ? ` (${statusFilter})` : '';
    if (!window.confirm(`Delete ALL${statusText} numbers in ${label}? This cannot be undone.`)) return;
    setDeleting(true);
    try {
      const res = await numberApi.bulkDelete({
        countryId: countryFilter,
        status: statusFilter || '',
        deleteAllInCountry: true,
      });
      showNotice(res.data?.message || `Deleted ${res.data?.deletedCount || 0} number(s).`);
      setSelectedIds([]);
      setPage(1);
      fetchNumbers();
    } catch (err) {
      showNotice(err.response?.data?.message || 'Country bulk delete failed', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const selectedCountryName = countries.find((c) => c._id === countryFilter)?.name;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="sm:flex sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Phone Number Fleet
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Upload .txt files, filter by country, select multiple numbers, and manage inventory.
          </p>
        </div>

        <div className="mt-4 sm:mt-0 flex flex-wrap gap-2">
          <button
            onClick={handleSync}
            disabled={syncing}
            className="inline-flex items-center px-3.5 py-2 border border-slate-200 dark:border-slate-800 rounded-xl text-sm font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 mr-2 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing...' : 'Sync Provider'}
          </button>
          <button
            onClick={() => setWaModalOpen(true)}
            className="inline-flex items-center px-3.5 py-2 bg-teal-600 hover:bg-teal-700 text-white font-semibold text-sm rounded-xl shadow-sm transition"
          >
            <ShieldCheck className="w-4 h-4 mr-2" />
            WhatsApp Checker
          </button>
          <button
            onClick={() => setUploadModalOpen(true)}
            className="inline-flex items-center px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm rounded-xl shadow-sm transition"
          >
            <Upload className="w-4 h-4 mr-2" />
            Upload .txt
          </button>
          <button
            onClick={() => setAddModalOpen(true)}
            className="inline-flex items-center px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm rounded-xl shadow-sm transition"
          >
            <Plus className="w-4 h-4 mr-2" />
            Add Number
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`p-3.5 rounded-xl flex items-center space-x-2 text-sm border ${
            banner.type === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
              : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          {banner.type === 'error' ? <AlertCircle className="w-5 h-5 shrink-0" /> : <CheckCircle className="w-5 h-5 shrink-0" />}
          <span>{banner.text}</span>
        </div>
      )}

      {/* Filter, Country, Search & Bulk Delete Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          <form onSubmit={handleSearchSubmit} className="flex-1 relative">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search phone number (e.g. +593981)..."
              className="w-full pl-10 pr-4 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white font-mono"
            />
          </form>

          <div className="flex flex-wrap items-center gap-2">
            <Filter className="w-4 h-4 text-slate-400 hidden sm:block" />
            <select
              value={countryFilter}
              onChange={(e) => {
                setCountryFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white"
            >
              <option value="">All Countries</option>
              {countries.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.flag} {c.name} ({c.dialCode})
                </option>
              ))}
            </select>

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
              <option value="whatsapp_active">WhatsApp Active (Sorted)</option>
              <option value="otp_used">OTP Used (Locked)</option>
              <option value="shown_used">Shown / Changed Stack</option>
              <option value="suspended">Suspended Only</option>
            </select>
          </div>
        </div>

        {/* Selection & Bulk Actions Row */}
        {(selectedIds.length > 0 || countryFilter || pagination?.total > 0) && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <div className="text-slate-500 dark:text-slate-400">
              Showing <strong>{numbers.length}</strong> of <strong>{pagination?.total || 0}</strong> number(s)
              {selectedIds.length > 0 && (
                <span className="ml-2 text-indigo-600 dark:text-indigo-400 font-semibold">
                  · {selectedIds.length} selected
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {selectedIds.length > 0 && (
                <button
                  onClick={handleBulkDeleteSelected}
                  disabled={deleting}
                  className="inline-flex items-center px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold transition disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5 mr-1.5" />
                  Delete Selected ({selectedIds.length})
                </button>
              )}
              {countryFilter && (
                <button
                  onClick={handleDeleteAllInCountry}
                  disabled={deleting}
                  className="inline-flex items-center px-3 py-1.5 rounded-lg border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-semibold transition disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5 mr-1.5" />
                  Delete All in {selectedCountryName || 'Country'}
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Numbers Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        {loading ? (
          <LoadingSpinner text="Loading phone inventory..." />
        ) : numbers.length === 0 ? (
          <div className="p-12 text-center text-slate-400">
            <PhoneCall className="w-10 h-10 mx-auto mb-3 opacity-50" />
            <h4 className="font-semibold text-slate-700 dark:text-slate-300">No numbers found</h4>
            <p className="text-xs mt-1">Upload a .txt file, add a number, or reset your filters.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wider font-semibold border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3.5 w-10">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAllVisible}
                      aria-label="Select all visible numbers"
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                    />
                  </th>
                  <th className="px-4 py-3.5">Phone Number</th>
                  <th className="px-4 py-3.5">Country</th>
                  <th className="px-4 py-3.5">Provider</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5">Capabilities</th>
                  <th className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {numbers.map((n) => {
                  const isChecked = selectedIds.includes(n._id);
                  return (
                    <tr
                      key={n._id}
                      className={`hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition ${
                        isChecked ? 'bg-indigo-50/50 dark:bg-indigo-950/20' : ''
                      }`}
                    >
                      <td className="px-4 py-3.5">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelectOne(n._id)}
                          aria-label={`Select ${n.number}`}
                          className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                        />
                      </td>
                      <td className="px-4 py-3.5 font-mono font-bold text-slate-900 dark:text-white">
                        {n.number}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center space-x-2">
                          <span className="text-lg">{n.countryId?.flag || '🏳️'}</span>
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            {n.countryId?.name || 'N/A'}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs font-mono text-slate-500 dark:text-slate-400">
                        {n.provider}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-col gap-1 items-start">
                          <Badge status={n.status} />
                          {n.whatsappStatus === 'registered' && (
                            <span className="text-[10px] font-semibold text-rose-500">WA Registered</span>
                          )}
                          {n.whatsappStatus === 'not_registered' && (
                            <span className="text-[10px] font-semibold text-emerald-500">WA Clean</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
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
                      <td className="px-4 py-3.5 text-right">
                        <button
                          onClick={() => handleDeleteSingle(n)}
                          disabled={deleting}
                          title="Delete number"
                          className="inline-flex items-center p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition disabled:opacity-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <Pagination pagination={pagination} onPageChange={(p) => setPage(p)} />
      </div>

      {/* Bulk Upload .txt Modal */}
      <Modal
        isOpen={uploadModalOpen}
        onClose={() => setUploadModalOpen(false)}
        title="Upload .txt File / Bulk Add Numbers"
        footer={
          <>
            <button
              onClick={() => setUploadModalOpen(false)}
              className="px-4 py-2 text-sm font-semibold rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              Cancel
            </button>
            <button
              onClick={handleBulkUpload}
              disabled={uploading}
              className="px-4 py-2 text-sm font-semibold rounded-xl text-white bg-emerald-600 hover:bg-emerald-700 transition disabled:opacity-50"
            >
              {uploading ? 'Uploading...' : 'Import Numbers'}
            </button>
          </>
        }
      >
        <form onSubmit={handleBulkUpload} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
              Select .txt File
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,text/plain,.csv"
              onChange={handleFileChange}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white"
            />
            {uploadFileName && (
              <p className="mt-1 text-xs text-emerald-600 flex items-center">
                <FileText className="w-3.5 h-3.5 mr-1" /> Loaded: {uploadFileName}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                Country Assignment
              </label>
              <select
                value={uploadCountryId}
                onChange={(e) => setUploadCountryId(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white"
              >
                <option value="">Auto-detect by dial code</option>
                {countries.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.flag} {c.name} ({c.dialCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                Provider Tag
              </label>
              <input
                type="text"
                value={uploadProvider}
                onChange={(e) => setUploadProvider(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
              Numbers Preview / Paste Directly (one per line)
            </label>
            <textarea
              rows={6}
              value={uploadText}
              onChange={(e) => setUploadText(e.target.value)}
              placeholder={'+593981234567\n+573101234567\n+201012345678'}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono text-slate-900 dark:text-white"
            />
          </div>
        </form>
      </Modal>

      {/* Add Single Number Modal */}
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
              placeholder="+593981234567"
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

      {/* WhatsApp Checker Modal */}
      <Modal
        isOpen={waModalOpen}
        onClose={() => setWaModalOpen(false)}
        title="WhatsApp Number Checker"
        footer={
          <button
            onClick={() => setWaModalOpen(false)}
            className="px-4 py-2 text-sm font-semibold rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            Close
          </button>
        }
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Checker Status</p>
              <p className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                {waState.status === 'connected'
                  ? `Connected (${waState.phone || 'Active'})`
                  : waState.pairingCode
                  ? 'Pairing Code Ready'
                  : waState.status === 'qr_ready'
                  ? 'QR Ready'
                  : waState.status === 'connecting'
                  ? 'Connecting...'
                  : 'Disconnected'}
              </p>
            </div>
            {waState.status === 'connected' ? (
              <button
                onClick={handleDisconnectWhatsApp}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 hover:bg-rose-100 transition"
              >
                Disconnect
              </button>
            ) : (
              <button
                onClick={handleConnectWhatsApp}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-300 transition"
              >
                QR Mode
              </button>
            )}
          </div>

          {waState.status !== 'connected' && (
            <form onSubmit={handleRequestPairingCode} className="space-y-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
                Link with Phone Number (Pairing Code)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={waPhoneInput}
                  onChange={(e) => setWaPhoneInput(e.target.value)}
                  placeholder="8801712345678"
                  className="flex-1 px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500 text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  disabled={waPairingLoading}
                  className="px-4 py-2 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 transition"
                >
                  {waPairingLoading ? 'Generating...' : 'Get Code'}
                </button>
              </div>
            </form>
          )}

          {waState.pairingCode && waState.status !== 'connected' && (
            <div className="p-4 bg-emerald-50 dark:bg-emerald-950/30 rounded-xl border border-emerald-200 dark:border-emerald-800 text-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                WhatsApp Pairing Code
              </p>
              <p className="text-2xl font-mono font-extrabold tracking-widest text-slate-900 dark:text-white mt-1">
                {waState.pairingCode.length === 8
                  ? `${waState.pairingCode.slice(0, 4)}-${waState.pairingCode.slice(4)}`
                  : waState.pairingCode}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Open WhatsApp → Linked Devices → Link a Device → Link with phone number instead
              </p>
            </div>
          )}

          {waState.qrDataUrl && waState.status === 'qr_ready' && !waState.pairingCode && (
            <div className="flex flex-col items-center p-4 bg-white rounded-xl border border-slate-200">
              <img src={waState.qrDataUrl} alt="WhatsApp QR" className="w-56 h-56" />
              <p className="text-xs text-slate-500 mt-2">
                Open WhatsApp → Linked Devices → Link a Device
              </p>
            </div>
          )}

          {waState.lastError && (
            <p className="text-xs text-rose-500 flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {waState.lastError}
            </p>
          )}

          {waResultMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-700 dark:text-emerald-300">
              {waResultMsg}
            </div>
          )}

          <div className="pt-2 flex flex-col gap-2">
            <button
              onClick={handleRunWhatsAppCheck}
              disabled={waChecking || waState.status !== 'connected'}
              className="w-full py-2.5 px-4 rounded-xl text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 transition"
            >
              {waChecking ? 'Checking Available Numbers...' : `Check & Sort Available${selectedCountryName ? ` (${selectedCountryName})` : ''}`}
            </button>
            <button
              onClick={() => {
                setStatusFilter('whatsapp_active');
                setPage(1);
                setWaModalOpen(false);
              }}
              className="w-full py-2 px-4 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              View Sorted WhatsApp Active Numbers
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
