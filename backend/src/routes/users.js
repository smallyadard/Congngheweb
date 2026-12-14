import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { readSheet, sendTemplate } from "../lib/excel.js";
import { uploadExcel } from "../lib/upload.js";

const router = Router();
router.use(authenticate, authorize("ADMIN"));

const ROLES = ["ADMIN", "TEACHER", "STUDENT"];
const DEFAULT_PASSWORD = "123456";

const select = {
  id: true, username: true, fullName: true, email: true, phone: true,
  dob: true, address: true, role: true, isActive: true, createdAt: true,
  facultyId: true, trainingSystemId: true,
};

const baseSchema = z.object({
  username: z.string().trim().min(3, "Tài khoản tối thiểu 3 ký tự"),
  fullName: z.string().trim().min(1, "Nhập họ tên"),
  role: z.enum(ROLES),
  email: z.string().trim().email("Email không hợp lệ").optional().or(z.literal("")),
  phone: z.string().trim().optional(),
  dob: z.string().optional().nullable(),
  address: z.string().trim().optional(),
  facultyId: z.number().int().nullable().optional(),
  trainingSystemId: z.number().int().nullable().optional(),
});
const createSchema = baseSchema.extend({
  password: z.string().min(6, "Mật khẩu tối thiểu 6 ký tự"),
});
const updateSchema = baseSchema.omit({ username: true });

const clean = (d) => ({
  ...d,
  email: d.email || null,
  phone: d.phone || null,
  address: d.address || null,
  dob: d.dob ? new Date(d.dob) : null,
  facultyId: d.facultyId ?? null,
  trainingSystemId: d.trainingSystemId ?? null,
});

const badRequest = (res, parsed) =>
  res.status(400).json({ message: parsed.error.issues[0].message });

const ROLE_MAP = {
  "quản trị viên": "ADMIN", admin: "ADMIN",
  "giáo viên": "TEACHER", teacher: "TEACHER",
  "sinh viên": "STUDENT", student: "STUDENT",
};


function handleDbError(err, res) {
  if (err.code === "P2002")
    return res.status(409).json({ message: "Tài khoản hoặc email đã tồn tại" });
  if (err.code === "P2025")
    return res.status(404).json({ message: "Không tìm thấy người dùng" });
  if (err.code === "P2003")
    return res.status(409).json({
      message: "Người dùng đã có dữ liệu liên quan. Hãy khóa tài khoản thay vì xóa.",
    });
  throw err;
}

function parseDate(v) {
  if (v === "" || v == null) return null;
  if (v instanceof Date) return v;
  const m = String(v).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return undefined;
  const d = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
  return d.getUTCDate() === +m[1] ? d : undefined;
}

router.get("/import-template", (req, res) =>
  sendTemplate(res, {
    filename: "mau-nhap-nguoi-dung.xlsx",
    headers: [
      "Tài khoản", "Họ và tên", "Vai trò", "Email", "Số điện thoại",
      "Ngày sinh", "Địa chỉ", "Mã khoa", "Hệ đào tạo", "Mật khẩu",
    ],
    widths: [16, 26, 16, 28, 16, 14, 30, 12, 18, 14],
    guide: [
      ["Cột", "Quy định"],
      ["Tài khoản", "Bắt buộc, tối thiểu 3 ký tự, không trùng"],
      ["Họ và tên", "Bắt buộc"],
      ["Vai trò", "Bắt buộc: Quản trị viên, Giáo viên hoặc Sinh viên"],
      ["Email", "Không bắt buộc, không trùng"],
      ["Số điện thoại", "Không bắt buộc"],
      ["Ngày sinh", "Không bắt buộc, theo dạng dd/mm/yyyy, ví dụ 25/03/2004"],
      ["Địa chỉ", "Không bắt buộc"],
      ["Mã khoa", "Không bắt buộc, phải trùng mã khoa đã tạo, ví dụ CNTT"],
      ["Hệ đào tạo", "Không bắt buộc, phải trùng tên hệ đã tạo, ví dụ Chính quy"],
      ["Mật khẩu", "Để trống thì dùng mật khẩu mặc định 123456"],
      [],
      ["Ví dụ", "sv002 | Lê Văn C | Sinh viên | c@mail.com | 0901234567 | 25/03/2004 | Hà Nội | CNTT | Chính quy"],
    ],
  })
);

router.post("/import", uploadExcel, async (req, res) => {
  let rows;
  try {
    rows = await readSheet(req.file.buffer, 10);
  } catch {
    return res.status(400).json({ message: "Không đọc được file. Hãy dùng đúng file mẫu (.xlsx)" });
  }
  if (!rows.length) return res.status(400).json({ message: "File không có dòng dữ liệu nào" });
  if (rows.length > 1000) return res.status(400).json({ message: "Mỗi lần nhập tối đa 1000 dòng" });

  const [faculties, systems, users] = await Promise.all([
    prisma.faculty.findMany({ select: { id: true, code: true } }),
    prisma.trainingSystem.findMany({ select: { id: true, name: true } }),
    prisma.user.findMany({ select: { username: true, email: true } }),
  ]);
  const facultyByCode = new Map(faculties.map((f) => [f.code.toLowerCase(), f.id]));
  const systemByName = new Map(systems.map((t) => [t.name.toLowerCase(), t.id]));
  const usedNames = new Set(users.map((u) => u.username.toLowerCase()));
  const usedEmails = new Set(users.map((u) => u.email?.toLowerCase()).filter(Boolean));
  const defaultHash = await bcrypt.hash(DEFAULT_PASSWORD, 10); // băm 1 lần, dùng lại cho mọi dòng

  const errors = [];
  const data = [];

  for (const { rowNumber, values } of rows) {
    const text = values.map((v) => (v instanceof Date ? "" : v));
    const [username, fullName, roleText, email, phone, , address, facultyCode, systemName, password] = text;
    const dob = parseDate(values[5]);
    const role = ROLE_MAP[roleText.toLowerCase()];
    const facultyId = facultyCode ? facultyByCode.get(facultyCode.toLowerCase()) : null;
    const systemId = systemName ? systemByName.get(systemName.toLowerCase()) : null;

    const problem =
      username.length < 3 ? "Tài khoản tối thiểu 3 ký tự"
      : usedNames.has(username.toLowerCase()) ? `Tài khoản "${username}" đã tồn tại trong hệ thống hoặc bị lặp trong file`
      : !fullName ? "Thiếu họ và tên"
      : !role ? "Vai trò phải là Quản trị viên, Giáo viên hoặc Sinh viên"
      : email && !z.string().email().safeParse(email).success ? "Email không hợp lệ"
      : email && usedEmails.has(email.toLowerCase()) ? `Email "${email}" đã tồn tại trong hệ thống hoặc bị lặp trong file`
      : dob === undefined ? "Ngày sinh phải theo dạng dd/mm/yyyy"
      : facultyCode && facultyId == null ? `Không có khoa mã "${facultyCode}"`
      : systemName && systemId == null ? `Không có hệ đào tạo "${systemName}"`
      : password && password.length < 6 ? "Mật khẩu tối thiểu 6 ký tự"
      : null;

    if (problem) {
      errors.push({ row: rowNumber, message: problem });
      continue;
    }

    usedNames.add(username.toLowerCase());
    if (email) usedEmails.add(email.toLowerCase());
    data.push({
      username, fullName, role,
      email: email || null,
      phone: phone || null,
      dob: dob ?? null,
      address: address || null,
      facultyId: facultyId ?? null,
      trainingSystemId: systemId ?? null,
      password: password ? await bcrypt.hash(password, 10) : defaultHash,
    });
  }

  try {
    if (data.length) await prisma.user.createMany({ data });
  } catch (err) {
    return handleDbError(err, res);
  }
  res.json({ imported: data.length, failed: errors.length, errors });
});

// Danh sách: phân trang + tìm kiếm + lọc
router.get("/", async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(100, Number(req.query.pageSize) || 10);
  const { search, role, isActive } = req.query;

  const where = {};
  if (search) {
    where.OR = ["username", "fullName", "email"].map((f) => ({
      [f]: { contains: search, mode: "insensitive" },
    }));
  }
  if (ROLES.includes(role)) where.role = role;
  if (isActive === "true" || isActive === "false") where.isActive = isActive === "true";

  const [total, items] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where, select, orderBy: { id: "desc" },
      skip: (page - 1) * pageSize, take: pageSize,
    }),
  ]);
  res.json({ items, total });
});

// Thêm
router.post("/", async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed);
  const { password, ...rest } = parsed.data;
  try {
    const user = await prisma.user.create({
      data: { ...clean(rest), password: await bcrypt.hash(password, 10) },
      select,
    });
    res.status(201).json(user);
  } catch (err) {
    handleDbError(err, res);
  }
});

// Sửa (không đổi tài khoản)
router.put("/:id", async (req, res) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed);
  const id = Number(req.params.id);
  if (id === req.user.id && parsed.data.role !== "ADMIN")
    return res.status(400).json({ message: "Không thể tự hạ quyền của chính mình" });
  try {
    const user = await prisma.user.update({
      where: { id }, data: clean(parsed.data), select,
    });
    res.json(user);
  } catch (err) {
    handleDbError(err, res);
  }
});

// Khóa / mở khóa
router.patch("/:id/status", async (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id)
    return res.status(400).json({ message: "Không thể khóa chính mình" });
  try {
    const user = await prisma.user.update({
      where: { id }, data: { isActive: Boolean(req.body.isActive) }, select,
    });
    res.json(user);
  } catch (err) {
    handleDbError(err, res);
  }
});

// Đặt lại mật khẩu
router.post("/:id/reset-password", async (req, res) => {
  const password = req.body.password || DEFAULT_PASSWORD;
  if (password.length < 6)
    return res.status(400).json({ message: "Mật khẩu tối thiểu 6 ký tự" });
  try {
    await prisma.user.update({
      where: { id: Number(req.params.id) },
      data: { password: await bcrypt.hash(password, 10) },
    });
    res.json({ message: `Đã đặt lại mật khẩu thành "${password}"` });
  } catch (err) {
    handleDbError(err, res);
  }
});

// Xóa
router.delete("/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id)
    return res.status(400).json({ message: "Không thể xóa chính mình" });
  try {
    await prisma.user.delete({ where: { id } });
    res.json({ message: "Đã xóa người dùng" });
  } catch (err) {
    handleDbError(err, res);
  }
});

export default router;