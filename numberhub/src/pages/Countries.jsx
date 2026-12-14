import React, { useEffect, useState } from 'react';
import { countryApi } from '../services/api';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { Modal } from '../components/Modal';
import { Badge } from '../components/Badge';
import { Globe, Plus, AlertCircle, CheckCircle2, XCircle, DollarSign, Edit2 } from 'lucide-react';

export const Countries = () => {
  const [countries, setCountries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [priceModalOpen, setPriceModalOpen] = useState(false);
  const [editingCountry, setEditingCountry] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const [formData, setFormData] = useState({
    name: '',
    code: '',
    dialCode: '+',
    flag: '',
    basePrice: 0.13,
    price: 0.15,
    isActive: true,
  });

  const [priceData, setPriceData] = useState({
    basePrice: 0.13,
    price: 0.15,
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
      const nextStatus = !country.isActive;
      await countryApi.updateCountry(country._id, { isActive: nextStatus });
      fetchCountries();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to toggle country status');
    }
  };

  const openPriceModal = (country) => {
    setEditingCountry(country);
    setPriceData({
      basePrice: country.basePrice !== undefined ? country.basePrice : 0.13,
      price: country.price !== undefined ? country.price : 0.15,
    });
    setPriceModalOpen(true);
  };

  const handleUpdatePrice = async (e) => {
    e.preventDefault();
    if (!editingCountry) return;
    setSubmitting(true);
    try {
      const bp = parseFloat(priceData.basePrice);
      const p = parseFloat(priceData.price);
      await countryApi.updateCountry(editingCountry._id, {
        basePrice: bp,
        price: p,
      });
      setPriceModalOpen(false);
      setEditingCountry(null);
      fetchCountries();
    } catch (err) {
      alert(err.response?.data?.message || 'Error updating price');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const bp = parseFloat(formData.basePrice) || 0.13;
      const p = parseFloat(formData.price) || bp + 0.02;
      await countryApi.createCountry({
        ...formData,
        basePrice: bp,
        price: p,
      });
      setModalOpen(false);
      setFormData({
        name: '',
        code: '',
        dialCode: '+',
        flag: '',
        basePrice: 0.13,
        price: 0.15,
        isActive: true,
      });
      fetchCountries();
    } catch (err) {
      alert(err.response?.data?.message || 'Error creating country');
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
            Configure country pricing (+2¢ profit margin) and toggle visibility on the Telegram bot.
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
          {countries.map((c) => {
            const sellingPrice = c.price !== undefined ? Number(c.price).toFixed(2) : '0.15';
            const baseCost = c.basePrice !== undefined ? Number(c.basePrice).toFixed(2) : '0.13';
            const profit = (Number(sellingPrice) - Number(baseCost)).toFixed(2);

            return (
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
                      </div>
                    </div>
                  </div>

                  <Badge
                    status={c.isActive ? 'active' : 'released'}
                    text={c.isActive ? 'Active on Bot' : 'Disabled on Bot'}
                  />
                </div>

                {/* Pricing Block */}
                <div className="mt-4 p-3 bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/40 rounded-xl flex items-center justify-between">
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 block">
                      Selling Price
                    </span>
                    <span className="text-lg font-black text-indigo-950 dark:text-indigo-200 font-mono">
                      ${sellingPrice} <span className="text-xs font-normal text-slate-500">USDT</span>
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                      Cost: ${baseCost}
                    </span>
                    <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                      +${profit} profit
                    </span>
                  </div>
                </div>

                {/* Inventory Breakdown */}
                <div className="grid grid-cols-2 gap-3 mt-4 pt-4 border-t border-slate-100 dark:border-slate-800">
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
                <div className="mt-4 pt-3 flex items-center justify-between border-t border-slate-100 dark:border-slate-800">
                  <button
                    onClick={() => openPriceModal(c)}
                    className="inline-flex items-center text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                  >
                    <Edit2 className="w-3.5 h-3.5 mr-1" />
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
                    {c.isActive ? 'Disable Country' : 'Enable Country'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Edit Price Modal */}
      <Modal
        isOpen={priceModalOpen}
        onClose={() => setPriceModalOpen(false)}
        title={`Edit Price for ${editingCountry?.flag} ${editingCountry?.name}`}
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
              {submitting ? 'Updating...' : 'Save Price'}
            </button>
          </>
        }
      >
        <form onSubmit={handleUpdatePrice} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
              Base API Cost ($)
            </label>
            <input
              type="number"
              step="0.01"
              required
              value={priceData.basePrice}
              onChange={(e) => {
                const bp = parseFloat(e.target.value) || 0;
                setPriceData({
                  basePrice: e.target.value,
                  price: (bp + 0.02).toFixed(2),
                });
              }}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
              Selling Price to User ($) <span className="text-emerald-600 font-bold">(Includes Profit)</span>
            </label>
            <input
              type="number"
              step="0.01"
              required
              value={priceData.price}
              onChange={(e) => setPriceData({ ...priceData, price: e.target.value })}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white font-mono"
            />
          </div>
        </form>
      </Modal>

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

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                Base API Cost ($)
              </label>
              <input
                type="number"
                step="0.01"
                required
                value={formData.basePrice}
                onChange={(e) => {
                  const bp = parseFloat(e.target.value) || 0;
                  setFormData({
                    ...formData,
                    basePrice: e.target.value,
                    price: (bp + 0.02).toFixed(2),
                  });
                }}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                Selling Price ($) (+2¢)
              </label>
              <input
                type="number"
                step="0.01"
                required
                value={formData.price}
                onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-white font-mono"
              />
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
};
