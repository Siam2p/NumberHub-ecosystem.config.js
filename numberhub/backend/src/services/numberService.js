const { PhoneNumber, Country, Assignment } = require('../models');
const { getProvider } = require('../providers');
const whatsappCheckerService = require('./whatsappCheckerService');

class NumberService {
  normalizePhoneNumber(raw) {
    let cleaned = String(raw || '').replace(/[\s\-().]/g, '').trim();
    if (/^\d{7,15}$/.test(cleaned)) {
      cleaned = `+${cleaned}`;
    }
    return cleaned;
  }

  getNumberVariants(cleaned) {
    const noPlus = cleaned.replace(/^\+/, '');
    return cleaned.startsWith('+') ? [cleaned, noPlus] : [cleaned, `+${noPlus}`];
  }

  async archivePreviouslyAssignedNumbers() {
    const previouslyAssignedIds = await Assignment.distinct('phoneNumberId');
    if (previouslyAssignedIds.length === 0) return 0;

    const stale = await PhoneNumber.find({
      _id: { $in: previouslyAssignedIds },
      status: 'available',
    })
      .select('_id hasReceivedOtp')
      .lean();

    for (const doc of stale) {
      await PhoneNumber.updateOne(
        { _id: doc._id, status: 'available' },
        { $set: { status: doc.hasReceivedOtp ? 'otp_used' : 'shown_used', currentAssignmentId: null } }
      );
    }
    if (stale.length > 0) {
      console.log(`[NumberService] Archived ${stale.length} previously assigned number(s) out of available pool.`);
    }
    return stale.length;
  }

  async getAvailableNumbers({ countryCode, limit = 50 } = {}) {
    const previouslyAssignedIds = await Assignment.distinct('phoneNumberId');
    const query = {
      status: 'available',
      hasReceivedOtp: { $ne: true },
      whatsappStatus: { $ne: 'registered' },
      ...(previouslyAssignedIds.length > 0 ? { _id: { $nin: previouslyAssignedIds } } : {}),
    };

    if (countryCode) {
      const country = await Country.findOne({ code: countryCode.toUpperCase() });
      if (!country) {
        throw new Error(`Country code "${countryCode}" not found`);
      }
      query.countryId = country._id;
    }

    const numbers = await PhoneNumber.find(query)
      .populate('countryId', 'name code flag dialCode')
      .limit(Math.max(limit, 50))
      .lean();

    // Fisher-Yates shuffle so available numbers rotate dynamically instead of repeating the same top rows
    for (let i = numbers.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [numbers[i], numbers[j]] = [numbers[j], numbers[i]];
    }

    return numbers.slice(0, limit);
  }

  async getNumberById(id) {
    return PhoneNumber.findById(id).populate('countryId', 'name code flag dialCode');
  }

  async getNumberByE164(e164Number) {
    // Clean spaces and dashes
    const cleanNumber = e164Number.replace(/\s+/g, '').trim();
    return PhoneNumber.findOne({ number: cleanNumber }).populate('countryId');
  }

  async listNumbers({ page = 1, limit = 20, status, countryId, search } = {}) {
    const query = {};
    if (status) query.status = status;
    if (countryId) query.countryId = countryId;
    if (search) {
      query.number = { $regex: search, $options: 'i' };
    }

    const skip = (page - 1) * limit;
    const [numbers, total, statusAgg] = await Promise.all([
      PhoneNumber.find(query)
        .populate('countryId', 'name code flag dialCode')
        .populate('currentAssignmentId')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      PhoneNumber.countDocuments(query),
      PhoneNumber.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    ]);

    const counts = {
      total: 0,
      available: 0,
      assigned: 0,
      otp_used: 0,
      shown_used: 0,
      whatsapp_active: 0,
      suspended: 0,
      maintenance: 0,
    };
    for (const row of statusAgg) {
      if (row._id && row._id in counts) {
        counts[row._id] = row.count;
      }
      counts.total += row.count;
    }

    return {
      numbers,
      counts,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async addAuthorizedNumber({ number, countryId, provider = 'mock', capabilities = ['sms'] }) {
    const cleaned = this.normalizePhoneNumber(number);
    if (!/^\+\d{7,15}$/.test(cleaned)) {
      const err = new Error('Invalid phone number format. Use E.164 format (e.g. +593996202154).');
      err.statusCode = 400;
      throw err;
    }

    const existing = await PhoneNumber.findOne({ number: { $in: this.getNumberVariants(cleaned) } }).lean();
    if (existing) {
      const err = new Error(`Phone number ${cleaned} already exists and cannot be added twice.`);
      err.statusCode = 409;
      throw err;
    }

    const country = await Country.findById(countryId);
    if (!country) {
      const err = new Error('Country not found.');
      err.statusCode = 404;
      throw err;
    }

    const created = await PhoneNumber.create({
      number: cleaned,
      countryId: country._id,
      provider,
      capabilities,
      status: 'available',
    });

    if (whatsappCheckerService.isConnected()) {
      await whatsappCheckerService.checkNumbers([created]).catch((err) => {
        console.warn('[NumberService] Auto WhatsApp check failed:', err.message);
      });
      return PhoneNumber.findById(created._id).populate('countryId', 'name code flag dialCode');
    }

    return created;
  }

  async updateAuthorizedNumber(id, { number, countryId, status, provider }) {
    const doc = await PhoneNumber.findById(id);
    if (!doc) {
      const err = new Error('Phone number not found.');
      err.statusCode = 404;
      throw err;
    }

    if (number !== undefined) {
      const cleaned = this.normalizePhoneNumber(number);
      if (!/^\+\d{7,15}$/.test(cleaned)) {
        const err = new Error('Invalid phone number format. Use E.164 format (e.g. +593996202154).');
        err.statusCode = 400;
        throw err;
      }
      const duplicate = await PhoneNumber.findOne({
        _id: { $ne: id },
        number: { $in: this.getNumberVariants(cleaned) },
      }).lean();
      if (duplicate) {
        const err = new Error(`Phone number ${cleaned} already exists and cannot be repeated twice.`);
        err.statusCode = 409;
        throw err;
      }
      doc.number = cleaned;
    }

    if (countryId !== undefined) {
      const country = await Country.findById(countryId);
      if (!country) {
        const err = new Error('Country not found.');
        err.statusCode = 404;
        throw err;
      }
      doc.countryId = country._id;
    }

    if (status !== undefined) {
      doc.status = status;
    }
    if (provider !== undefined) {
      doc.provider = String(provider).trim() || doc.provider;
    }

    await doc.save();
    return PhoneNumber.findById(doc._id).populate('countryId', 'name code flag dialCode');
  }

  async deleteAuthorizedNumber(id) {
    const doc = await PhoneNumber.findById(id);
    if (!doc) {
      const err = new Error('Phone number not found.');
      err.statusCode = 404;
      throw err;
    }
    await Assignment.updateMany(
      { phoneNumberId: id, status: 'active' },
      { $set: { status: 'released', releasedAt: new Date(), releasedReason: 'admin_revoked' } }
    );
    await PhoneNumber.deleteOne({ _id: id });
    return doc;
  }

  async bulkDeleteNumbers({ ids = [], countryId = '', status = '' } = {}) {
    const query = {};
    if (Array.isArray(ids) && ids.length > 0) {
      query._id = { $in: ids };
    } else if (countryId) {
      query.countryId = countryId;
      if (status) query.status = status;
    } else {
      const err = new Error('Provide either ids or countryId to bulk delete.');
      err.statusCode = 400;
      throw err;
    }

    const matching = await PhoneNumber.find(query).select('_id').lean();
    const targetIds = matching.map((d) => d._id);
    if (targetIds.length === 0) {
      return { deletedCount: 0 };
    }

    await Assignment.updateMany(
      { phoneNumberId: { $in: targetIds }, status: 'active' },
      { $set: { status: 'released', releasedAt: new Date(), releasedReason: 'admin_revoked' } }
    );

    const res = await PhoneNumber.deleteMany({ _id: { $in: targetIds } });
    return { deletedCount: res.deletedCount || 0 };
  }

  /**
   * Sync inventory from SMS provider for a given country or all countries
   */
  async syncInventory(countryCode) {
    const provider = getProvider();
    const countriesToSync = countryCode
      ? [await Country.findOne({ code: countryCode.toUpperCase() })]
      : await Country.find({ isActive: true });

    let addedCount = 0;
    const results = [];

    for (const country of countriesToSync) {
      if (!country) continue;
      const providerNumbers = await provider.getAvailableNumbers(country.code);

      for (const item of providerNumbers) {
        const existing = await PhoneNumber.findOne({ number: item.number });
        if (!existing) {
          await PhoneNumber.create({
            number: item.number,
            countryId: country._id,
            provider: provider.name,
            providerNumberId: item.providerNumberId,
            capabilities: item.capabilities || ['sms'],
            status: 'available',
          });
          addedCount++;
        }
      }

      results.push({
        country: country.code,
        foundInProvider: providerNumbers.length,
      });
    }

    return {
      syncedCountries: results.length,
      newNumbersAdded: addedCount,
      details: results,
    };
  }

  /**
   * Bulk stock phone numbers from raw text (e.g. uploaded .txt file).
   * Automatically detects country by dialCode prefix.
   */
  async bulkStockFromText(rawText, { provider = 'manual' } = {}) {
    const countries = await Country.find().lean();
    const sortedCountries = [...countries].sort((a, b) => {
      const lenDiff = (b.dialCode || '').length - (a.dialCode || '').length;
      if (lenDiff !== 0) return lenDiff;
      if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
      if (a.code === 'US') return -1;
      if (b.code === 'US') return 1;
      return (a.name || '').localeCompare(b.name || '');
    });

    const tokens = String(rawText || '')
      .split(/[\r\n,;]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    const seenInFile = new Set();
    let addedTotal = 0;
    let duplicates = 0;
    let invalid = 0;
    const unmatched = [];
    const countryCounts = new Map();

    const createdDocs = [];
    for (const token of tokens) {
      let cleaned = token.replace(/[\s\-().]/g, '');
      if (/^\d{7,15}$/.test(cleaned)) {
        cleaned = `+${cleaned}`;
      }
      if (!/^\+\d{7,15}$/.test(cleaned)) {
        invalid++;
        continue;
      }
      if (seenInFile.has(cleaned)) {
        duplicates++;
        continue;
      }
      seenInFile.add(cleaned);

      const matchedCountry = sortedCountries.find(
        (c) => c.dialCode && cleaned.startsWith(c.dialCode.trim())
      );
      if (!matchedCountry) {
        unmatched.push(cleaned);
        continue;
      }

      const existing = await PhoneNumber.findOne({
        number: { $in: this.getNumberVariants(cleaned) },
      })
        .select('_id')
        .lean();
      if (existing) {
        duplicates++;
        continue;
      }

      const created = await PhoneNumber.create({
        number: cleaned,
        countryId: matchedCountry._id,
        provider,
        capabilities: ['sms'],
        status: 'available',
      });
      createdDocs.push(created);

      addedTotal++;
      const cid = String(matchedCountry._id);
      if (!countryCounts.has(cid)) {
        countryCounts.set(cid, { country: matchedCountry, count: 0 });
      }
      countryCounts.get(cid).count += 1;
    }

    let whatsappActiveCount = 0;
    if (createdDocs.length > 0 && whatsappCheckerService.isConnected()) {
      try {
        const waRes = await whatsappCheckerService.checkNumbers(createdDocs);
        whatsappActiveCount = waRes.whatsappActiveCount || 0;
      } catch (err) {
        console.warn('[NumberService] Bulk auto WhatsApp check failed:', err.message);
      }
    }

    return {
      addedTotal,
      duplicates,
      invalid,
      unmatched,
      whatsappActiveCount,
      byCountry: Array.from(countryCounts.values()),
    };
  }
}

module.exports = new NumberService();
