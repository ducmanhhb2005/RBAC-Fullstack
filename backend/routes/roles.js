const express = require("express");
const Role = require("../models/Role");
const User = require("../models/User");
const Permission = require("../models/Permission");
const { authenticate, requirePermission } = require("../middleware/auth");
const { missingPermissions } = require("../utils/rbac");
const {
  fail, detail, notAllowedFields, isObjectId, parsePaging, parseSort,
  escapeRegex, pageMeta, roleView,
} = require("../utils/http");

const router = express.Router();
router.use(authenticate);

async function loadRole(req, res, next) {
  if (!isObjectId(req.params.roleId)) {
    return fail(res, 404, "ROLE_NOT_FOUND", "Không tìm thấy vai trò.");
  }
  const role = await Role.findById(req.params.roleId);
  if (!role) return fail(res, 404, "ROLE_NOT_FOUND", "Không tìm thấy vai trò.");
  req.role = role;
  next();
}

async function checkPermissionList(perms) {
  if (!Array.isArray(perms) || !perms.every((permission) => typeof permission === "string")) {
    return {
      status: 400,
      code: "VALIDATION_ERROR",
      details: [detail("permissions", "INVALID_TYPE", "permissions phải là mảng mã quyền.")],
    };
  }
  const known = new Set((await Permission.find({ code: { $in: perms } })).map((permission) => permission.code));
  const unknown = [...new Set(perms)].filter((permission) => !known.has(permission));
  if (unknown.length) {
    return {
      status: 400,
      code: "PERMISSION_NOT_FOUND",
      details: unknown.map((permission) => detail("permissions", "NOT_FOUND", `Quyền '${permission}' không tồn tại.`)),
    };
  }
  return null;
}

router.get("/", requirePermission("roles:read"), async (req, res) => {
  const details = [];
  const { page, limit } = parsePaging(req.query, details);
  const sort = parseSort(req.query.sort || "name", ["name", "code", "createdAt"], details);
  if (details.length) {
    return fail(res, 400, "INVALID_QUERY_PARAMETER", "Tham số truy vấn không hợp lệ.", details);
  }

  const filter = {};
  if (req.query.q) {
    const regex = { $regex: escapeRegex(String(req.query.q).trim()), $options: "i" };
    filter.$or = [{ name: regex }, { code: regex }];
  }
  const [roles, totalItems] = await Promise.all([
    Role.find(filter).sort({ ...sort, _id: 1 }).skip((page - 1) * limit).limit(limit),
    Role.countDocuments(filter),
  ]);
  const data = await Promise.all(roles.map(async (role) =>
    roleView(role, await User.countDocuments({ roles: role._id, status: { $ne: "deleted" } })),
  ));
  res.json({ data, meta: pageMeta(page, limit, totalItems) });
});

router.post("/", requirePermission("roles:create"), async (req, res) => {
  const body = req.body || {};
  const details = notAllowedFields(body, ["code", "name", "description", "permissions"]);
  if (body.permissions !== undefined) {
    const permissionError = await checkPermissionList(body.permissions);
    if (permissionError) {
      return fail(res, permissionError.status, permissionError.code, "Danh sách quyền không hợp lệ.", permissionError.details);
    }
  }
  if (details.length) {
    return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);
  }
  const permissions = body.permissions || [];
  const missing = missingPermissions(permissions, req.permissions);
  if (missing.length) {
    return fail(res, 403, "PRIVILEGE_ESCALATION", `Không thể cấp quyền vượt quyền: ${missing.join(", ")}.`);
  }
  if (await Role.exists({ code: String(body.code || "").trim() })) {
    return fail(res, 409, "ROLE_CODE_EXISTS", "Mã vai trò đã tồn tại.");
  }
  const role = await Role.create({
    code: body.code,
    name: body.name,
    description: body.description,
    permissions,
  });
  res.status(201).location(`${req.baseUrl}/${role._id}`).json(roleView(role, 0));
});

router.get("/:roleId", requirePermission("roles:read"), loadRole, async (req, res) => {
  const userCount = await User.countDocuments({ roles: req.role._id, status: { $ne: "deleted" } });
  res.json(roleView(req.role, userCount));
});

router.patch("/:roleId", requirePermission("roles:update"), loadRole, async (req, res) => {
  const body = req.body || {};
  const details = notAllowedFields(body, ["name", "description"]);
  if (details.length) {
    return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);
  }
  if ("name" in body) req.role.name = body.name;
  if ("description" in body) req.role.description = body.description;
  await req.role.save();
  const userCount = await User.countDocuments({ roles: req.role._id, status: { $ne: "deleted" } });
  res.json(roleView(req.role, userCount));
});

router.delete("/:roleId", requirePermission("roles:delete"), loadRole, async (req, res) => {
  if (req.role.isSystem) {
    return fail(res, 409, "SYSTEM_ROLE_PROTECTED", "Không thể xóa vai trò hệ thống.");
  }
  const inUse = await User.exists({ roles: req.role._id, status: { $ne: "deleted" } });
  if (inUse) {
    return fail(res, 409, "ROLE_IN_USE", "Vai trò đang được gán cho người dùng.");
  }
  await Role.deleteOne({ _id: req.role._id });
  res.status(204).end();
});

router.get("/:roleId/permissions", requirePermission("roles:read"), loadRole, async (req, res) => {
  const permissions = await Permission.find({ code: { $in: req.role.permissions } }).sort({ resource: 1, code: 1 });
  const data = permissions.map((permission) => ({
    code: permission.code,
    resource: permission.resource,
    action: permission.action,
    description: permission.description,
  }));
  res.json({ data, meta: { totalItems: data.length } });
});

router.put("/:roleId/permissions", requirePermission("roles:update"), loadRole, async (req, res) => {
  if (req.role.isSystem) {
    return fail(res, 409, "SYSTEM_ROLE_PROTECTED", "Không thể thay đổi quyền của vai trò hệ thống.");
  }
  const permissions = req.body?.permissions;
  const permissionError = await checkPermissionList(permissions);
  if (permissionError) {
    return fail(res, permissionError.status, permissionError.code, "Danh sách quyền không hợp lệ.", permissionError.details);
  }
  // PUT gửi cả bộ quyền, nhưng chỉ cần kiểm tra những quyền được thêm hoặc gỡ.
  const added = permissions.filter((permission) => !req.role.permissions.includes(permission));
  const removed = req.role.permissions.filter((permission) => !permissions.includes(permission));
  const missing = missingPermissions([...added, ...removed], req.permissions);
  if (missing.length) {
    return fail(res, 403, "PRIVILEGE_ESCALATION", `Thay đổi quyền vượt quá quyền của bạn: ${missing.join(", ")}.`);
  }
  req.role.permissions = [...new Set(permissions)];
  await req.role.save();
  const userCount = await User.countDocuments({ roles: req.role._id, status: { $ne: "deleted" } });
  res.json(roleView(req.role, userCount));
});

module.exports = router;
