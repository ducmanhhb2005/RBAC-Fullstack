require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const Permission = require("./models/Permission");
const Role = require("./models/Role");
const User = require("./models/User");

const PERMISSIONS = [
  ["users:read", "Xem danh sách và chi tiết người dùng"],
  ["users:create", "Tạo người dùng"],
  ["users:update", "Sửa thông tin, khóa/mở khóa người dùng"],
  ["users:delete", "Xóa người dùng"],
  ["roles:read", "Xem vai trò và quyền của vai trò"],
  ["roles:create", "Tạo vai trò"],
  ["roles:update", "Sửa vai trò, thay bộ quyền của vai trò"],
  ["roles:delete", "Xóa vai trò"],
  ["roles:assign", "Gán / gỡ vai trò cho người dùng"],
  ["permissions:read", "Xem danh mục quyền"],
].map(([code, description]) => ({
  code,
  resource: code.split(":")[0],
  action: code.split(":")[1],
  description,
}));

const ROLE_PERMISSIONS = Object.fromEntries(PERMISSIONS.map((permission) => [permission.code, permission.code]));
const allPermissions = PERMISSIONS.map((permission) => permission.code);

const ROLES = [
  { code: "super-admin", name: "Quản trị viên tối cao", description: "Toàn quyền hệ thống", isSystem: true, permissions: allPermissions },
  { code: "user-manager", name: "Quản lý người dùng", description: "Quản lý người dùng", isSystem: true, permissions: ["users:read", "users:create", "users:update", "roles:read", "roles:assign", "permissions:read"] },
  { code: "auditor", name: "Kiểm toán viên", description: "Chỉ xem dữ liệu", isSystem: true, permissions: ["users:read", "roles:read", "permissions:read"] },
  { code: "member", name: "Thành viên", description: "Vai trò mặc định", isSystem: true, permissions: [] },
  { code: "tro-giang", name: "Trợ giảng", description: "Vai trò tùy chỉnh hỗ trợ xem dữ liệu", isSystem: false, permissions: ["users:read", "roles:read"] },
];

const USERS = [
  { email: "20225000@sis.hust.edu.vn", fullName: "Nguyễn Sinh Viên", phone: "+84900000001", password: "Admin@2026", roles: ["super-admin"] },
  { email: "quan.ly@sis.hust.edu.vn", fullName: "Trần Quản Lý", phone: "+84900000002", password: "Admin@2026", roles: ["user-manager"] },
  { email: "kiem.toan@sis.hust.edu.vn", fullName: "Lê Kiểm Toán", phone: "+84900000003", password: "Admin@2026", roles: ["auditor"] },
  { email: "thanhvien@sis.hust.edu.vn", fullName: "Phạm Thành Viên", phone: null, password: "Admin@2026", roles: ["member"] },
];

async function seed() {
  await mongoose.connect(process.env.MONGODB_URI);
  await Promise.all([
    Permission.deleteMany({}),
    Role.deleteMany({}),
    User.deleteMany({}),
  ]);
  await Promise.all([Permission.init(), Role.init(), User.init()]);
  await Permission.insertMany(PERMISSIONS);
  const roles = await Role.insertMany(ROLES);
  const roleIds = Object.fromEntries(roles.map((role) => [role.code, role._id]));

  for (const user of USERS) {
    await User.create({
      email: user.email,
      fullName: user.fullName,
      phone: user.phone,
      passwordHash: await bcrypt.hash(user.password, 10),
      roles: user.roles.map((code) => roleIds[code]),
    });
  }

  console.log(`Đã tạo ${PERMISSIONS.length} quyền, ${roles.length} vai trò và ${USERS.length} người dùng.`);
  await mongoose.disconnect();
}

seed().catch(async (error) => {
  console.error("Seed error:", error.message);
  await mongoose.disconnect();
  process.exit(1);
});
