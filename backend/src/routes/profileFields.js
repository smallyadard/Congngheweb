import { Router } from "express";
import crypto from "crypto";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { badRequest, handleDbError } from "../lib/http.js";
import { ROLES, ensureProfileFields, locksOf } from "../lib/profileFields.js";

const router = Router();
router.use(authenticate, authorize("ADMIN"));

const MAX_CUSTOM = 20;
const withMeta = (f) => ({ ...f, locked: locksOf(f) });
const order = [{ sortOrder: "asc" }, { id: "asc" }];

const label = z.string().trim().min(1, "Nhập tên trường").max(60, "Tên trường tối đa 60 ký tự");

router.get("/", async (req, res) => {
  const role = String(req.query.role || "");
  if (!ROLES.includes(role)) return res.status(400).json({ message: "Vai trò không hợp lệ" });
  await ensureProfileFields();
  const fields = await prisma.profileField.findMany({ where: { role }, orderBy: order });
  res.json(fields.map(withMeta));
});

const createSchema = z.object({
  role: z.enum(ROLES),
  label,
  type: z.enum(["TEXT", "TEXTAREA", "NUMBER", "DATE"]),
  visible: z.boolean().default(true),
  editable: z.boolean().default(true),
  required: z.boolean().default(false),
});

router.post("/", async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed);
  const d = parsed.data;
  await ensureProfileFields();

  const existing = await prisma.profileField.findMany({
    where: { role: d.role }, select: { label: true, builtin: true, sortOrder: true },
  });
  if (existing.filter((f) => !f.builtin).length >= MAX_CUSTOM)
    return res.status(409).json({ message: `Mỗi vai trò tối đa ${MAX_CUSTOM} trường tùy chỉnh` });
  if (existing.some((f) => f.label.toLowerCase() === d.label.toLowerCase()))
    return res.status(409).json({ message: "Tên trường đã tồn tại trong vai trò này" });

  try {
    const field = await prisma.profileField.create({
      data: {
        ...d,
        key: `x_${crypto.randomBytes(4).toString("hex")}`,
        builtin: false,
        sortOrder: Math.max(-1, ...existing.map((f) => f.sortOrder)) + 1,
      },
    });
    res.status(201).json(withMeta(field));
  } catch (err) {
    handleDbError(err, res);
  }
});

const updateSchema = z.object({
  label: label.optional(),
  visible: z.boolean().optional(),
  editable: z.boolean().optional(),
  required: z.boolean().optional(),
});

router.put("/:id", async (req, res) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed);
  const id = Number(req.params.id);

  const field = await prisma.profileField.findUnique({ where: { id } });
  if (!field) return res.status(404).json({ message: "Không tìm thấy trường" });

  const data = { ...parsed.data };
  if (data.label) {
    const dup = await prisma.profileField.findFirst({
      where: { role: field.role, id: { not: id }, label: { equals: data.label, mode: "insensitive" } },
    });
    if (dup) return res.status(409).json({ message: "Tên trường đã tồn tại trong vai trò này" });
  }

  // Các trường hệ thống có công tắc bị khóa
  const locks = locksOf(field);
  if (locks.visible) data.visible = true;
  if (locks.editable) data.editable = false;
  if (field.builtin && locks.required) data.required = field.key === "fullName";

  res.json(withMeta(await prisma.profileField.update({ where: { id }, data })));
});

router.post("/:id/move", async (req, res) => {
  const direction = req.body?.direction;
  if (direction !== "up" && direction !== "down")
    return res.status(400).json({ message: "Hướng di chuyển không hợp lệ" });

  const field = await prisma.profileField.findUnique({ where: { id: Number(req.params.id) } });
  if (!field) return res.status(404).json({ message: "Không tìm thấy trường" });

  const list = await prisma.profileField.findMany({
    where: { role: field.role }, orderBy: order, select: { id: true },
  });
  const i = list.findIndex((x) => x.id === field.id);
  const j = direction === "up" ? i - 1 : i + 1;
  if (j >= 0 && j < list.length) {
    [list[i], list[j]] = [list[j], list[i]];
    await prisma.$transaction(
      list.map((x, idx) => prisma.profileField.update({ where: { id: x.id }, data: { sortOrder: idx } }))
    );
  }
  res.json({ ok: true });
});

router.delete("/:id", async (req, res) => {
  const field = await prisma.profileField.findUnique({ where: { id: Number(req.params.id) } });
  if (!field) return res.status(404).json({ message: "Không tìm thấy trường" });
  if (field.builtin)
    return res.status(409).json({ message: "Trường hệ thống không thể xóa. Hãy tắt hiển thị nếu không muốn dùng." });

  await prisma.profileField.delete({ where: { id: field.id } });
  res.json({ message: "Đã xóa trường" });
});

export default router;