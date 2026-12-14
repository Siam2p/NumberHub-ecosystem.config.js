// Export or import the local MongoDB `numberhub` database to/from db-backup.json
// Usage:
//   node db-backup.js export
//   node db-backup.js import
const fs = require('fs');
const path = require('path');
const { mongoose, connectDB } = require('./src/config/db');

const BACKUP_FILE = path.join(__dirname, 'db-backup.json');

async function run() {
  const mode = process.argv[2];
  if (!['export', 'import'].includes(mode)) {
    console.error('Usage: node db-backup.js <export|import>');
    process.exit(1);
  }

  await connectDB();
  const db = mongoose.connection.db;

  if (mode === 'export') {
    const { EJSON } = require('bson');
    const collections = await db.listCollections().toArray();
    const data = {};
    for (const col of collections) {
      data[col.name] = await db.collection(col.name).find({}).toArray();
    }
    fs.writeFileSync(BACKUP_FILE, EJSON.stringify(data, null, 0, { relaxed: false }), 'utf8');
    console.log(`Exported ${Object.keys(data).length} collections to ${BACKUP_FILE}`);
  } else {
    if (!fs.existsSync(BACKUP_FILE)) {
      console.error(`Backup file not found: ${BACKUP_FILE}`);
      process.exit(1);
    }
    const { EJSON } = require('bson');
    const raw = fs.readFileSync(BACKUP_FILE, 'utf8');
    const data = EJSON.parse(raw, { relaxed: false });
    for (const [name, docs] of Object.entries(data)) {
      if (!Array.isArray(docs) || docs.length === 0) continue;
      await db.collection(name).deleteMany({});
      await db.collection(name).insertMany(docs);
      console.log(`Imported ${docs.length} docs into ${name}`);
    }
    console.log('Database import complete.');
  }

  await mongoose.connection.close();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
