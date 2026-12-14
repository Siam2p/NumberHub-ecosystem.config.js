import React, { useEffect, useState } from 'react';
import { countryApi } from '../services/api';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { Modal } from '../components/Modal';
import { Badge } from '../components/Badge';
import { Globe, Plus, AlertCircle, CheckCircle2, XCircle } from 'lucide-react';

export const Countries = () => {
  const [countries, setCountries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [priceModalOpen, setPriceModalOpen] = useState(false);
  const [selectedCountry, setSelectedCountry] = useState(null);
  const [editPrice, setEditPrice] = useState('0.08');
  const [submitting, setSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    code: '',
    dialCode: '+',
    flag: '',
    price: 0.08,
    isActive: true,
  });

  const fetchCountries = async () => {
    try {
      setLoading(true);
      const res = await countryApi.getCountries();
      if (res.data?.success) {
        setCountries(res.data.countries);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCountries();
  }, []);

  const handleToggleStatus = async (country) => {
    try {
      await countryApi.updateCountry(country._id, { isActive: !country.isActive });
      fetchCountries();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to toggle country status');
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await countryApi.createCountry({
        ...formData,
        price: Number(formData.price || 0),
      });
      setModalOpen(false);
      setFormData({ name: '', code: '', dialCode: '+', flag: '', price: 0.08, isActive: true });
      fetchCountries();
    } catch (err) {
      alert(err.response?.data?.message || 'Error creating country');
    } finally {
      setSubmitting(false);
    }
  };

  const openPriceModal = (country) => {
    setSelectedCountry(country);
    setEditPrice(Number(country.price ?? 0.1).toFixed(2));
    setPriceModalOpen(true);
  };

  const handleUpdatePrice = async (e) => {
    e.preventDefault();
    if (!selectedCountry) return;
    setSubmitting(true);
    try {
      await countryApi.updateCountry(selectedCountry._id, {
        price: Math.max(0, Number(editPrice) || 0),
      });
      setPriceModalOpen(false);
      setSelectedCountry(null);
      fetchCountries();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update price');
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
            Countries & Fleets
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Configure regional coverage and monitor live phone number stock per country.
          </p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="mt-3 sm:mt-0 inline-flex items-center px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm rounded-xl shadow-sm transition"
        >
          <Plus className="w-4 h-4 mr-2" />
          Add Country
        </button>
      </div>

      {loading ? (
        <LoadingSpinner text="Loading country inventory..." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {countries.map((c) => (
            <div
              key={c._id}
              className={`bg-white dark:bg-slate-900 border rounded-2xl p-6 shadow-sm transition-all ${
                c.isActive
                  ? 'border-slate-200 dark:border-slate-800'
                  : 'border-slate-200 dark:border-slate-800 opacity-60 bg-slate-50/50'
              }`}
            >
              <div className="flex items-start justify-between">
                <div className="flex items-center space-x-3">
                  <span className="text-3xl">{c.flag}</span>
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      {c.name}
                    </h3>
                    <div className="flex items-center space-x-2 text-xs text-slate-400 mt-0.5">
                      <span className="font-mono font-semibold">{c.code}</span>
                      <span>•</span>
                      <span>{c.dialCode}</span>
                      <span>•</span>
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        ${Number(c.price ?? 0.1).toFixed(2)}/OTP
                      </span>
                    </div>
                  </div>
                </div>

                <Badge
                  status={c.isActive ? 'active' : 'released'}
                  text={c.isActive ? 'Active' : 'Disabled'}
                />
              </div>

              {/* Inventory Breakdown */}
              <div className="grid grid-cols-2 gap-3 mt-6 pt-5 border-t border-slate-100 dark:border-slate-800">
                <div className="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl">
                  <span className="text-xs text-slate-400 block font-medium">Available</span>
                  <span className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
                    {c.availableNumbers || 0}
                  </span>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl">
                  <span className="text-xs text-slate-400 block font-medium">Total Leased</span>
                  <span className="text-lg font-bold text-slate-700 dark:text-slate-300">
                    {c.totalNumbers || 0}
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="mt-4 pt-3 flex items-center justify-between gap-2">
                <button
                  onClick={() => openPriceModal(c)}
                  className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-indigo-500/20 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition"
                >
                  Edit Price
                </button>
                <button
                  onClick={() => handleToggleStatus(c)}
                  className={`text-xs font-semibold px-3 py-1.5 rounded-lg border transition ${
                    c.isActive
                      ? 'border-rose-500/20 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                      : 'border-emerald-500/20 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                  }`}
                >
                  {c.isActive ? 'Deactivate Country' : 'Activate Country'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Country Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add New Country Coverage"
        footer={
          <>
            <button
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-semibold rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              Cancel
            </button>
            <button
              onClick={handleCreate}
              disabled={submitting}
              className="px-4 py-2 text-sm font-semibold rounded-xl text-white bg-indigo-600 hover:bg-indigo-700 transition"
            >
              {submitting ? 'Saving...' : 'Add Country'}
            </button>
          </>
        }
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
              Country Name
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Australia"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                ISO Code (2-Letters)
              </label>
              <input
                type="text"
                required
                maxLength={2}
                placeholder="AU"
                value={formData.code}
                onChange={(e) => setFormData({ ...formData, code: e.target.value.toUpperCase() })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white uppercase font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                Dial Code
              </label>
              <input
                type="text"
                required
                placeholder="+61"
                value={formData.dialCode}
                onChange={(e) => setFormData({ ...formData, dialCode: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                Flag Emoji
              </label>
              <input
                type="text"
                required
                placeholder="🇦🇺"
                value={formData.flag}
                onChange={(e) => setFormData({ ...formData, flag: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                OTP Price ($)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                placeholder="0.08"
                value={formData.price}
                onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white font-mono"
              />
            </div>
          </div>
        </form>
      </Modal>

      {/* Edit OTP Price Modal */}
      <Modal
        isOpen={priceModalOpen}
        onClose={() => setPriceModalOpen(false)}
        title={`Edit OTP Price — ${selectedCountry?.flag || ''} ${selectedCountry?.name || ''}`}
        footer={
          <>
            <button
              onClick={() => setPriceModalOpen(false)}
              className="px-4 py-2 text-sm font-semibold rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              Cancel
            </button>
            <button
              onClick={handleUpdatePrice}
              disabled={submitting}
              className="px-4 py-2 text-sm font-semibold rounded-xl text-white bg-indigo-600 hover:bg-indigo-700 transition"
            >
              {submitting ? 'Saving...' : 'Save Price'}
            </button>
          </>
        }
      >
        <form onSubmit={handleUpdatePrice} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
              Price per OTP (USD)
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              required
              value={editPrice}
              onChange={(e) => setEditPrice(e.target.value)}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white font-mono"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
};
