const db = require('../../config/db');

let ensureColumnPromise;

exports.ensureColumn = async () => {
  if (!ensureColumnPromise) {
    ensureColumnPromise = (async () => {
      const [columns] = await db.execute("SHOW COLUMNS FROM lessons LIKE 'instrument'");
      if (!columns.length) {
        await db.execute('ALTER TABLE lessons ADD COLUMN instrument VARCHAR(50) NULL AFTER coach_id');
      }
    })();
  }

  try {
    await ensureColumnPromise;
  } catch (error) {
    ensureColumnPromise = null;
    throw error;
  }
};