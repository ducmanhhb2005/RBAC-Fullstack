const express = require("express");
const Permission = require("../models/Permission");
const { authenticate, requirePermission } = require("../middleware/auth");

const router = express.Router();
router.use(authenticate);

router.get("/", requirePermission("permissions:read"), async (req, res) => {
  const filter = req.query.resource ? { resource: String(req.query.resource) } : {};
  const permissions = await Permission.find(filter).sort({ resource: 1, code: 1 });
  const data = permissions.map((permission) => ({
    code: permission.code,
    resource: permission.resource,
    action: permission.action,
    description: permission.description,
  }));
  res.json({ data, meta: { totalItems: data.length } });
});

module.exports = router;
