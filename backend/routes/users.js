const express = require("express");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const Role = require("../models/Role");
const Permission = require("../models/Permission");
const { authenticate, requirePermission } = require("../middleware/auth");
const { missingPermissions, isLastSuperAdmin } = require("../utils/rbac");
const {
  fail, detail, notAllowedFields, isObjectId, parsePaging, parseSort,
  escapeRegex, pageMeta, userView, roleSummary,
} = require("../utils/http");

const router = express.Router();
router.use(authenticate);

async function loadUser(req, res, next) {
  if (!isObjectId(req.params.userId)) {
    return fail(res, 404, "USER_NOT_FOUND", "Không tìm thấy người dùng.");
  }
  const user = await User.findOne({
    _id: req.params.userId,
    status: { $ne: "deleted" },
  }).populate("roles");
  if (!user) return fail(res, 404, "USER_NOT_FOUND", "Không tìm thấy người dùng.");
  req.target = user;
  next();
}

async function loadRole(req, res, next) {
  if (!isObjectId(req.params.roleId)) {
    return fail(res, 404, "ROLE_NOT_FOUND", "Không tìm thấy vai trò.");
  }
  const role = await Role.findById(req.params.roleId);
  if (!role) return fail(res, 404, "ROLE_NOT_FOUND", "Không tìm thấy vai trò.");
  req.role = role;
  next();
}

router.get("/", requirePermission("users:read"), async (req, res) => {
  const query = req.query;
  const details = [];
  const { page, limit } = parsePaging(query, details);
  const sort = parseSort(query.sort || "-createdAt", ["fullName", "email", "createdAt", "lastLoginAt"], details);
  if (query.status && !["active", "locked"].includes(query.status)) {
    details.push(detail("status", "INVALID_VALUE", "status phải là active hoặc locked."));
  }
  if (query.q !== undefined && String(query.q).trim().length > 0 && String(query.q).trim().length < 2) {
    details.push(detail("q", "TOO_SHORT", "q phải có ít nhất 2 ký tự."));
  }
  if (query.roleId && !isObjectId(query.roleId)) {
    details.push(detail("roleId", "INVALID_VALUE", "roleId không phải ObjectId hợp lệ."));
  }
  if (details.length) {
    return fail(res, 400, "INVALID_QUERY_PARAMETER", "Tham số truy vấn không hợp lệ.", details);
  }

  const filter = { status: query.status || { $ne: "deleted" } };
  if (query.roleId) filter.roles = query.roleId;
  if (query.q) {
    const regex = { $regex: escapeRegex(String(query.q).trim()), $options: "i" };
    filter.$or = [{ fullName: regex }, { email: regex }];
  }

  const [items, totalItems] = await Promise.all([
    User.find(filter).sort({ ...sort, _id: 1 }).skip((page - 1) * limit).limit(limit).populate("roles"),
    User.countDocuments(filter),
  ]);
  res.json({ data: items.map(userView), meta: pageMeta(page, limit, totalItems) });
});

const PASSWORD_RE = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

router.post("/", requirePermission("users:create"), async (req, res) => {
  const body = req.body || {};
  const details = notAllowedFields(body, ["email", "fullName", "phone", "password", "roleIds"]);

  if (!body.password) {
    details.push(detail("password", "REQUIRED", "Mật khẩu không được để trống."));
  } else if (!PASSWORD_RE.test(body.password)) {
    details.push(detail("password", "WEAK_PASSWORD", "Mật khẩu tối thiểu 8 ký tự, có chữ hoa, chữ số và ký tự đặc biệt."));
  }
  if (body.roleIds !== undefined) {
    if (!Array.isArray(body.roleIds) || body.roleIds.some((roleId) => !isObjectId(roleId))) {
      details.push(detail("roleIds", "INVALID_VALUE", "roleIds phải là mảng ObjectId hợp lệ."));
    }
  }
  if (details.length) {
    return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);
  }

  let roles = [];
  const roleIds = [...new Set(body.roleIds || [])];
  if (roleIds.length) {
    if (!req.permissions.has("roles:assign")) {
      return fail(res, 403, "FORBIDDEN", "Gán vai trò khi tạo người dùng cần quyền roles:assign.");
    }
    roles = await Role.find({ _id: { $in: roleIds } });
    if (roles.length !== roleIds.length) {
      return fail(res, 400, "ROLE_NOT_FOUND", "Có vai trò không tồn tại trong roleIds.");
    }
    const missing = missingPermissions(roles.flatMap((role) => role.permissions), req.permissions);
    if (missing.length) {
      return fail(res, 403, "PRIVILEGE_ESCALATION", `Không thể gán vai trò vượt quyền: ${missing.join(", ")}.`);
    }
  } else {
    roles = await Role.find({ code: "member" });
  }

  const email = String(body.email || "").trim().toLowerCase();
  if (await User.exists({ email })) {
    return fail(res, 409, "EMAIL_ALREADY_EXISTS", "Email đã được sử dụng.");
  }

  const user = await User.create({
    email,
    fullName: body.fullName,
    phone: body.phone ?? null,
    passwordHash: await bcrypt.hash(body.password, 10),
    roles: roles.map((role) => role._id),
  });
  await user.populate("roles");
  res.status(201).location(`${req.baseUrl}/${user._id}`).json(userView(user));
});

router.get("/:userId", requirePermission("users:read"), loadUser, (req, res) => {
  res.json(userView(req.target));
});

router.patch("/:userId", requirePermission("users:update"), loadUser, async (req, res) => {
  const body = req.body || {};
  const details = notAllowedFields(body, ["fullName", "phone", "email", "status"]);
  if (body.status !== undefined && !["active", "locked"].includes(body.status)) {
    details.push(detail("status", "INVALID_VALUE", "status phải là active hoặc locked."));
  }
  if (details.length) {
    return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);
  }

  if (body.status === "locked") {
    if (String(req.target._id) === String(req.user._id)) {
      return fail(res, 403, "SELF_ACTION_FORBIDDEN", "Không thể tự khóa tài khoản của mình.");
    }
    if (await isLastSuperAdmin(req.target)) {
      return fail(res, 409, "LAST_SUPER_ADMIN", "Không thể khóa super-admin cuối cùng.");
    }
  }

  if (body.email !== undefined) {
    const email = String(body.email).trim().toLower();
    if (await User.exists({ email, _id: { $ne: req.target._id } })) {
      return fail(res, 409, "EMAIL_ALREADY_EXISTS", "Email đã được sử dụng.");
    }
  }

  for (const key of ["fullName", "phone", "email", "status"]) {
    if (key in body) req.target[key] = body[key];
  }
  await req.target.save();
  await req.target.populate("roles");
  res.json(userView(req.target));
});

router.delete("/:userId", requirePermission("users:delete"), loadUser, async (req, res) => {
  if (String(req.target._id) === String(req.user._id)) {
    return fail(res, 403, "SELF_ACTION_FORBIDDEN", "Không thể tự xóa tài khoản của mình.");
  }
  if (await isLastSuperAdmin(req.target)) {
    return fail(res, 409, "LAST_SUPER_ADMIN", "Không thể xóa super-admin cuối cùng.");
  }
  // Xóa mềm để email của tài khoản đã xóa vẫn được giữ chỗ theo BR-01.
  req.target.status = "deleted";
  await req.target.save();
  res.status(204).end();
});

router.get("/:userId/roles", requirePermission("users:read"), loadUser, (req, res) => {
  const roles = (req.target.roles || []).map(roleSummary);
  res.json({ data: roles, meta: { totalItems: roles.length } });
});

router.put("/:userId/roles/:roleId", requirePermission("roles:assign"), loadUser, loadRole, async (req, res) => {
  const missing = missingPermissions(req.role.permissions, req.permissions);
  if (missing.length) {
    return fail(res, 403, "PRIVILEGE_ESCALATION", `Không thể gán vai trò '${req.role.code}' vì bạn không có quyền: ${missing.join(", ")}.`);
  }
  // Nếu trình duyệt gửi lại cùng yêu cầu PUT, $addToSet sẽ không thêm trùng vai trò.
  await User.updateOne({ _id: req.target._id }, { $addToSet: { roles: req.role._id } });
  res.status(204).end();
});

router.delete("/:userId/roles/:roleId", requirePermission("roles:assign"), loadUser, loadRole, async (req, res) => {
  if (String(req.target._id) === String(req.user._id)) {
    return fail(res, 403, "SELF_ACTION_FORBIDDEN", "Không thể tự gỡ vai trò của chính mình.");
  }
  const missing = missingPermissions(req.role.permissions, req.permissions);
  if (missing.length) {
    return fail(res, 403, "PRIVILEGE_ESCALATION", `Không thể gỡ vai trò '${req.role.code}' vì bạn không có quyền: ${missing.join(", ")}.`);
  }
  if (req.role.code === "super-admin" && await isLastSuperAdmin(req.target)) {
    return fail(res, 409, "LAST_SUPER_ADMIN", "Không thể gỡ vai trò super-admin cuối cùng.");
  }
  await User.updateOne({ _id: req.target._id }, { $pull: { roles: req.role._id } });
  res.status(204).end();
});

module.exports = router;
