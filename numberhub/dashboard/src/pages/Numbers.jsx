import React, { useEffect, useState } from 'react';
import { numberApi, countryApi } from '../services/api';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { Badge } from '../components/Badge';
import { Modal } from '../components/Modal';
import { Pagination } from '../components/Pagination';
import { PhoneCall, Search, Plus, Filter, CheckCircle, Upload, ShieldCheck, AlertCircle, Trash2 } from 'lucide-react';

export const Numbers = () => {
  const [numbers, setNumbers] = useState([]);
  const [counts, setCounts] = useState(null);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [countryFilter, setCountryFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [deleting, setDeleting] = useState(false);
  const [page, setPage] = useState(1);
  const [countries, setCountries] = useState([]);

  const [uploadSuccess, setUploadSuccess] = useState('');

  // Upload Numbers Modal state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [bulkText, setBulkText] = useState('');

  // WhatsApp Checker Modal state
  const [waModalOpen, setWaModalOpen] = useState(false);
  const [waState, setWaState] = useState({ status: 'disconnected', qrDataUrl: null, pairingCode: null, phone: null, lastError: null });
  const [waPhoneInput, setWaPhoneInput] = useState('');
  const [waPairingLoading, setWaPairingLoading] = useState(false);
  const [waChecking, setWaChecking] = useState(false);
  const [waResultMsg, setWaResultMsg] = useState('');

  const fetchNumbers = async () => {
    try {
      setLoading(true);
      const res = await numberApi.getNumbers({
        page,
        limit: 15,
        search,
        status: statusFilter || undefined,
        countryId: countryFilter || undefined,
      });
      if (res.data?.success) {
        setNumbers(res.data.numbers);
        setCounts(res.data.counts || null);
        setPagination(res.data.pagination);
        setSelectedIds([]);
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
  }, [page, statusFilter, countryFilter]);

  const toggleSelectAll = () => {
    if (numbers.length === 0) return;
    if (selectedIds.length === numbers.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(numbers.map((n) => n._id));
    }
  };

  const toggleSelectOne = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleDeleteOne = async (id, numStr) => {
    if (deleting) return;
    if (!window.confirm(`Delete ${numStr}?`)) return;
    setDeleting(true);
    try {
      await numberApi.deleteNumber(id);
      fetchNumbers();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to delete number');
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteSelected = async () => {
    if (deleting || selectedIds.length === 0) return;
    if (!window.confirm(`Delete ${selectedIds.length} selected number(s)?`)) return;
    setDeleting(true);
    try {
      const res = await numberApi.bulkDeleteNumbers({ ids: selectedIds });
      setUploadSuccess(res.data?.message || 'Deleted selected numbers.');
      fetchNumbers();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to delete selected numbers');
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteByCountry = async () => {
    if (deleting || !countryFilter) return;
    const cName = countries.find((c) => c._id === countryFilter)?.name || 'selected country';
    const scopeLabel = statusFilter ? `${cName} (${statusFilter})` : cName;
    if (!window.confirm(`Delete ALL numbers for ${scopeLabel}? This cannot be undone.`)) return;
    setDeleting(true);
    try {
      const res = await numberApi.bulkDeleteNumbers({
        countryId: countryFilter,
        status: statusFilter || undefined,
      });
      setUploadSuccess(res.data?.message || 'Deleted country numbers.');
      fetchNumbers();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to delete country numbers');
    } finally {
      setDeleting(false);
    }
  };

  const fetchWhatsAppStatus = async () => {
    try {
      const res = await numberApi.getWhatsAppStatus();
      if (res.data?.success) {
        setWaState(res.data);
      }
    } catch {
      // Ignore
    }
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
      const res = await numberApi.checkWhatsAppNumbers(200);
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

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    fetchNumbers();
  };

  const runBulkUpload = async (rawText) => {
    if (!rawText || !rawText.trim()) return;
    setSubmitting(true);
    setUploadSuccess('');
    try {
      const res = await numberApi.bulkUploadNumbers(rawText);
      if (res.data?.success) {
        setUploadSuccess(res.data.message || 'Numbers uploaded successfully.');
        setAddModalOpen(false);
        setBulkText('');
        fetchNumbers();
        setTimeout(() => setUploadSuccess(''), 6000);
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to upload numbers');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setBulkText(text);
    await runBulkUpload(text);
    e.target.value = '';
  };

  const handleBulkSubmit = async (e) => {
    e.preventDefault();
    await runBulkUpload(bulkText);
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
            Manage authorized phone number inventory and inspect assignments.
          </p>
        </div>

        <div className="mt-4 sm:mt-0 flex flex-wrap gap-2">
          <button
            onClick={() => setWaModalOpen(true)}
            className="inline-flex items-center px-4 py-2 border border-emerald-200 dark:border-emerald-800 rounded-xl text-sm font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition"
          >
            <ShieldCheck className="w-4 h-4 mr-2" />
            WhatsApp Checker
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

      {uploadSuccess && (
        <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl flex items-center space-x-2 text-emerald-700 dark:text-emerald-300 text-sm">
          <CheckCircle className="w-5 h-5 shrink-0" />
          <span>{uploadSuccess}</span>
        </div>
      )}

      {/* Number Inventory Counts */}
      {counts && (
        <div className="flex flex-wrap items-center gap-2">
          {[
            { label: 'Total', value: counts.total, filter: '', cls: 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200' },
            { label: 'Available', value: counts.available, filter: 'available', cls: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' },
            { label: 'Assigned', value: counts.assigned, filter: 'assigned', cls: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300' },
            { label: 'OTP Used', value: counts.otp_used, filter: 'otp_used', cls: 'bg-rose-500/10 text-rose-700 dark:text-rose-300' },
            { label: 'Shown Stack', value: counts.shown_used, filter: 'shown_used', cls: 'bg-slate-500/10 text-slate-700 dark:text-slate-300' },
            { label: 'WhatsApp Active', value: counts.whatsapp_active, filter: 'whatsapp_active', cls: 'bg-teal-500/10 text-teal-700 dark:text-teal-300' },
          ].map((item) => (
            <button
              key={item.label}
              onClick={() => {
                setStatusFilter(item.filter);
                setPage(1);
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${item.cls} ${
                statusFilter === item.filter ? 'ring-2 ring-indigo-500 border-transparent' : 'border-slate-200/60 dark:border-slate-700/60'
              }`}
            >
              {item.label}: {item.value}
            </button>
          ))}
          {pagination && (statusFilter || search) && (
            <span className="ml-auto text-xs font-semibold text-slate-500 dark:text-slate-400">
              Filtered: {pagination.total} number(s)
            </span>
          )}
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

        <div className="flex flex-wrap items-center gap-2">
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
                {c.flag} {c.name}
              </option>
            ))}
          </select>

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
            <option value="whatsapp_active">WhatsApp Active (Sorted)</option>
            <option value="otp_used">OTP Used (Locked)</option>
            <option value="shown_used">Shown / Changed Stack</option>
            <option value="suspended">Suspended Only</option>
          </select>

          {selectedIds.length > 0 && (
            <button
              onClick={handleDeleteSelected}
              disabled={deleting}
              className="inline-flex items-center px-3 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-50 transition"
            >
              <Trash2 className="w-3.5 h-3.5 mr-1.5" />
              Delete Selected ({selectedIds.length})
            </button>
          )}

          {countryFilter && (
            <button
              onClick={handleDeleteByCountry}
              disabled={deleting}
              className="inline-flex items-center px-3 py-2 rounded-xl text-xs font-semibold bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/30 disabled:opacity-50 transition"
            >
              <Trash2 className="w-3.5 h-3.5 mr-1.5" />
              Delete Country All
            </button>
          )}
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
            <p className="text-xs mt-1">Try resetting your search filter or add numbers.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-400 text-xs uppercase tracking-wider font-semibold border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3.5 w-10">
                    <input
                      type="checkbox"
                      checked={numbers.length > 0 && selectedIds.length === numbers.length}
                      onChange={toggleSelectAll}
                      className="rounded border-slate-300 dark:border-slate-600"
                      aria-label="Select all numbers"
                    />
                  </th>
                  <th className="px-6 py-3.5">Phone Number</th>
                  <th className="px-6 py-3.5">Country</th>
                  <th className="px-6 py-3.5">Status</th>
                  <th className="px-6 py-3.5">Capabilities</th>
                  <th className="px-6 py-3.5 text-right">Added On</th>
                  <th className="px-6 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {numbers.map((n) => (
                  <tr key={n._id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition">
                    <td className="px-4 py-4">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(n._id)}
                        onChange={() => toggleSelectOne(n._id)}
                        className="rounded border-slate-300 dark:border-slate-600"
                        aria-label={`Select ${n.number}`}
                      />
                    </td>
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
                    <td className="px-6 py-4 text-right">
                      <button
                        onClick={() => handleDeleteOne(n._id, n.number)}
                        disabled={deleting}
                        className="inline-flex items-center px-2 py-1 text-xs font-semibold rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50 transition"
                        title="Delete Number"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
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

      {/* Upload Numbers Modal */}
      <Modal
        isOpen={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        title="Upload Numbers (.txt)"
        footer={
          <>
            <button
              onClick={() => setAddModalOpen(false)}
              className="px-4 py-2 text-sm font-semibold rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              Cancel
            </button>
            <button
              onClick={handleBulkSubmit}
              disabled={submitting || !bulkText.trim()}
              className="px-4 py-2 text-sm font-semibold rounded-xl text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 transition"
            >
              {submitting ? 'Uploading...' : 'Upload Numbers'}
            </button>
          </>
        }
      >
        <form onSubmit={handleBulkSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-2">
              Upload .txt File (Auto-detects country & notifies users)
            </label>
            <label className="flex flex-col items-center justify-center w-full h-28 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl cursor-pointer bg-slate-50 dark:bg-slate-800/40 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
              <Upload className="w-6 h-6 text-indigo-500 mb-1.5" />
              <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                {submitting ? 'Uploading...' : 'Choose a .txt file to upload automatically'}
              </span>
              <span className="text-xs text-slate-400 mt-0.5">One phone number per line</span>
              <input
                type="file"
                accept=".txt,text/plain"
                onChange={handleFileChange}
                disabled={submitting}
                className="hidden"
              />
            </label>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
              Or Paste Numbers (one per line)
            </label>
            <textarea
              rows={5}
              placeholder={"+12025550199\n+447700900142\n+905321234567"}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white font-mono"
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
              {waChecking ? 'Checking Available Numbers...' : 'Check & Sort Available Numbers'}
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
