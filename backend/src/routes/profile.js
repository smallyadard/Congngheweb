import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { authenticate } from "../middleware/auth.js";
import { builtinOf, ensureProfileFields } from "../lib/profileFields.js";
import { parseDateKey } from "../lib/dates.js";

const router = Router();
router.use(authenticate);

const extraOf = (user) =>
  user.extra && typeof user.extra === "object" && !Array.isArray(user.extra) ? user.extra : {};

async function buildProfile(userId, role) {
  await ensureProfileFields();
  const [user, fields] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      include: { faculty: { select: { name: true } }, trainingSystem: { select: { name: true } } },
    }),
    prisma.profileField.findMany({
      where: { role, visible: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    }),
  ]);
  const extra = extraOf(user);

  const valueOf = (f) => {
    if (!f.builtin) return extra[f.key] ?? null;
    if (f.key === "dob") return user.dob ? user.dob.toISOString().slice(0, 10) : null;
    if (f.key === "faculty") return user.faculty?.name ?? null;
    if (f.key === "trainingSystem") return user.trainingSystem?.name ?? null;
    return user[f.key] ?? null;
  };

  return {
    role,
    fields: fields.map((f) => ({
      key: f.key, label: f.label, type: f.type, builtin: f.builtin,
      required: f.required || f.key === "fullName",
      editable: f.editable && !builtinOf(f.key)?.readonly,
      value: valueOf(f),
    })),
  };
}

// Kiểm tra và chuẩn hóa một giá trị theo kiểu của trường
function parseValue(f, raw) {
  const required = f.required || f.key === "fullName";
  const empty = raw === null || raw === undefined || (typeof raw === "string" && raw.trim() === "");
  if (empty) return required ? { error: `Nhập ${f.label.toLowerCase()}` } : { value: null };
  if (typeof raw !== "string" && typeof raw !== "number")
    return { error: `${f.label} không hợp lệ` };

  if (f.type === "NUMBER") {
    const n = Number(raw);
    return Number.isFinite(n) ? { value: n } : { error: `${f.label} phải là số` };
  }
  if (f.type === "DATE")
    return typeof raw === "string" && parseDateKey(raw) ? { value: raw } : { error: `${f.label} không hợp lệ` };

  const v = String(raw).trim();
  const max = f.type === "TEXTAREA" ? 2000 : 255;
  if (v.length > max) return { error: `${f.label} tối đa ${max} ký tự` };
  if (f.key === "email" && !z.string().email().safeParse(v).success)
    return { error: "Email không hợp lệ" };
  return { value: v };
}

router.get("/", async (req, res) => {
  res.json(await buildProfile(req.user.id, req.user.role));
});

router.put("/", async (req, res) => {
  const values = req.body?.values;
  if (!values || typeof values !== "object" || Array.isArray(values))
    return res.status(400).json({ message: "Dữ liệu không hợp lệ" });

  await ensureProfileFields();
  const fields = await prisma.profileField.findMany({
    where: { role: req.user.role, visible: true },
  });
  const byKey = new Map(fields.map((f) => [f.key, f]));

  const data = {};
  const extraChanges = new Map();

  for (const [key, raw] of Object.entries(values)) {
    const f = byKey.get(key);
    if (!f) return res.status(400).json({ message: "Có trường thông tin không hợp lệ" });
    if (!f.editable || builtinOf(key)?.readonly)
      return res.status(403).json({ message: `Bạn không được phép sửa "${f.label}"` });

    const parsed = parseValue(f, raw);
    if (parsed.error) return res.status(400).json({ message: parsed.error });

    if (!f.builtin) extraChanges.set(key, parsed.value);
    else if (key === "dob") data.dob = parsed.value ? parseDateKey(parsed.value) : null;
    else data[key] = parsed.value;
  }

  if (extraChanges.size) {
    const current = await prisma.user.findUnique({
      where: { id: req.user.id }, select: { extra: true },
    });
    const extra = { ...extraOf(current) };
    for (const [key, value] of extraChanges) {
      if (value === null) delete extra[key];
      else extra[key] = value;
    }
    data.extra = extra;
  }

  try {
    await prisma.user.update({ where: { id: req.user.id }, data });
  } catch (err) {
    if (err.code === "P2002") return res.status(409).json({ message: "Email đã được sử dụng" });
    throw err;
  }
  res.json(await buildProfile(req.user.id, req.user.role));
});

const passwordSchema = z.object({
  currentPassword: z.string().min(1, "Nhập mật khẩu hiện tại"),
  newPassword: z.string().min(6, "Mật khẩu mới tối thiểu 6 ký tự").max(72, "Mật khẩu mới tối đa 72 ký tự"),
});

router.put("/password", async (req, res) => {
  const parsed = passwordSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0].message });
  const { currentPassword, newPassword } = parsed.data;

  const user = await prisma.user.findUnique({ where: { id: req.user.id }, select: { password: true } });
  // Dùng mã 400 (không phải 401) để giao diện không tự đăng xuất
  if (!(await bcrypt.compare(currentPassword, user.password)))
    return res.status(400).json({ message: "Mật khẩu hiện tại không đúng" });
  if (currentPassword === newPassword)
    return res.status(400).json({ message: "Mật khẩu mới phải khác mật khẩu hiện tại" });

  await prisma.user.update({
    where: { id: req.user.id }, data: { password: await bcrypt.hash(newPassword, 10) },
  });
  res.json({ message: "Đã đổi mật khẩu" });
});

export default router;