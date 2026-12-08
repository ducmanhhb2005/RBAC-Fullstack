const Role = require("../models/Role");
const User = require("../models/User");

const missingPermissions = (codes, myPermissions) =>
  [...new Set(codes)].filter((code) => !myPermissions.has(code));

async function isLastSuperAdmin(user) {
  const superAdmin = await Role.findOne({ code: "super-admin" });
  if (!superAdmin || !user.roles.some((role) => String(role._id || role) === String(superAdmin._id))) {
    return false;
  }
  return await User.countDocuments({
    _id: { $ne: user._id },
    status: "active",
    roles: superAdmin._id,
  }) === 0;
}

module.exports = { missingPermissions, isLastSuperAdmin };
