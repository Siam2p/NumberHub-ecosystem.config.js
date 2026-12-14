const { connectDB, mongoose } = require('../config/db');
const config = require('../config');
const { Country, PhoneNumber, Admin, User, Assignment, Message, AuditLog } = require('../models');

const sampleCountries = [
  { name: 'United States', code: 'US', dialCode: '+1', flag: '🇺🇸', isActive: true },
  { name: 'United Kingdom', code: 'GB', dialCode: '+44', flag: '🇬🇧', isActive: true },
  { name: 'Canada', code: 'CA', dialCode: '+1', flag: '🇨🇦', isActive: true },
  { name: 'Germany', code: 'DE', dialCode: '+49', flag: '🇩🇪', isActive: true },
  { name: 'Netherlands', code: 'NL', dialCode: '+31', flag: '🇳🇱', isActive: true },
  { name: 'France', code: 'FR', dialCode: '+33', flag: '🇫🇷', isActive: true },
];

const sampleNumbersByCode = {
  US: [
    '+12025550143',
    '+12025550189',
    '+13125550198',
    '+14155550167',
    '+12125550174',
    '+17025550112',
  ],
  GB: [
    '+447700900142',
    '+447700900281',
    '+447700900355',
    '+447700900490',
  ],
  CA: [
    '+14165550183',
    '+16045550194',
    '+15145550122',
  ],
  DE: [
    '+491512345678',
    '+491512345679',
    '+491512345680',
  ],
  NL: [
    '+31612345678',
    '+31612345679',
  ],
  FR: [
    '+33612345678',
    '+33612345679',
  ],
};

const seedDatabase = async () => {
  try {
    await connectDB();
    console.log('[Seed] Seeding database...');

    // 1. Seed or update Admin
    let admin = await Admin.findOne({ email: config.adminEmail.toLowerCase() });
    if (!admin) {
      const passwordHash = await Admin.hashPassword(config.adminPassword);
      admin = await Admin.create({
        email: config.adminEmail.toLowerCase(),
        passwordHash,
        name: 'System Superadmin',
        role: 'superadmin',
      });
      console.log(`[Seed] Created default admin: ${admin.email}`);
    } else {
      console.log(`[Seed] Default admin already exists: ${admin.email}`);
    }

    // 2. Seed Countries
    const countryMap = {};
    for (const cData of sampleCountries) {
      let country = await Country.findOne({ code: cData.code });
      if (!country) {
        country = await Country.create(cData);
        console.log(`[Seed] Created country: ${country.flag} ${country.name} (${country.code})`);
      } else {
        // Keep active and updated
        country.name = cData.name;
        country.flag = cData.flag;
        country.dialCode = cData.dialCode;
        await country.save();
      }
      countryMap[cData.code] = country;
    }

    // 3. Seed Authorized Phone Numbers
    let totalCreated = 0;
    for (const [code, numbers] of Object.entries(sampleNumbersByCode)) {
      const country = countryMap[code];
      if (!country) continue;

      for (let i = 0; i < numbers.length; i++) {
        const num = numbers[i];
        const existing = await PhoneNumber.findOne({ number: num });
        if (!existing) {
          await PhoneNumber.create({
            number: num,
            countryId: country._id,
            provider: 'mock',
            providerNumberId: `mock-num-${code.toLowerCase()}-${i + 1}`,
            capabilities: ['sms'],
            status: 'available',
          });
          totalCreated++;
        }
      }
    }
    console.log(`[Seed] Verified inventory. Added ${totalCreated} new phone numbers.`);

    // 4. Audit Log the seed action
    await AuditLog.create({
      adminId: admin._id,
      adminEmail: admin.email,
      action: 'SYSTEM_SEED',
      targetType: 'System',
      details: {
        countriesCount: sampleCountries.length,
        numbersCreated: totalCreated,
      },
    });

    console.log('[Seed] Database seeding completed successfully.');
  } catch (error) {
    console.error('[Seed] Error seeding database:', error);
    throw error;
  }
};

if (require.main === module) {
  seedDatabase()
    .then(async () => {
      await mongoose.connection.close();
      process.exit(0);
    })
    .catch(async () => {
      await mongoose.connection.close();
      process.exit(1);
    });
}

module.exports = { seedDatabase };
