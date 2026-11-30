exports.updateProfileEmail = async (id, email) => {
  await db.execute('UPDATE users SET email = ? WHERE id = ?', [email, id]);
};