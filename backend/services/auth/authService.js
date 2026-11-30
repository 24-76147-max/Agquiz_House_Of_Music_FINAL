exports.updateProfileEmail = async (id, email) => {
  const user = await userModel.findById(id);
  if (!user || !user.is_active) throw httpError(401, 'Please log in again.');

  try {
    await userModel.updateProfileEmail(id, email.trim().toLowerCase());
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      throw httpError(409, 'An account with this email already exists.');
    }
    throw err;
  }

  return toPublic(await userModel.findById(id));
};