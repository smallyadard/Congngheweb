import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { badRequest, handleDbError } from "../lib/http.js";
import { readSheet, sendTemplate } from "../lib/excel.js";
import { uploadExcel } from "../lib/upload.js";
import { MAX_PERIOD, checkSlots, findConflict, parseSchedule } from "../lib/classRules.js";
import { canAccessClass } from "../middleware/classAccess.js";
import { removeStored } from "../lib/uploadDocs.js";

const router = Router();
router.use(authenticate);

const include = {
  course: { select: { id: true, code: true, name: true, credits: true } },
  semester: { select: { id: true, name: true, isOpen: true, startDate: true, endDate: true } },
  teacher: { select: { id: true, username: true, fullName: true } },
  slots: { orderBy: [{ dayOfWeek: "asc" }, { startPeriod: "asc" }] },
  _count: { select: { enrollments: true } },
};
const toDto = ({ _count, ...c }) => ({ ...c, enrolled: _count.enrollments });

const slotSchema = z.object({
  dayOfWeek: z.number("Chọn thứ").int().min(2).max(8),
  startPeriod: z.number("Nhập tiết bắt đầu").int().min(1).max(MAX_PERIOD, `Tiết học từ 1 đến ${MAX_PERIOD}`),
  endPeriod: z.number("Nhập tiết kết thúc").int().min(1).max(MAX_PERIOD, `Tiết học từ 1 đến ${MAX_PERIOD}`),
  room: z.string().trim().optional().nullable(),
});
const schema = z.object({
  code: z.string().trim().min(1, "Nhập mã lớp"),
  courseId: z.number("Chọn môn học").int(),
  semesterId: z.number("Chọn học kỳ").int(),
  teacherId: z.number("Chọn giáo viên").int(),
  capacity: z.number("Nhập sĩ số tối đa").int().min(1, "Sĩ số tối thiểu 1").max(500, "Sĩ số tối đa 500"),
  slots: z.array(slotSchema).min(1, "Thêm ít nhất một buổi học"),
});
const msgs = {
  duplicate: "Mã lớp đã tồn tại",
  inUse: "Môn học, học kỳ hoặc giáo viên không hợp lệ",
};
const cleanSlots = (slots) =>
  slots.map((s) => ({
    dayOfWeek: s.dayOfWeek, startPeriod: s.startPeriod, endPeriod: s.endPeriod, room: s.room || null,
  }));

// Trả về { status, message } nếu dữ liệu không hợp lệ
async function validate(d, excludeId) {
  const slotError = checkSlots(d.slots);
  if (slotError) return { status: 400, message: slotError };
  const teacher = await prisma.user.findUnique({
    where: { id: d.teacherId }, select: { role: true },
  });
  if (teacher?.role !== "TEACHER") return { status: 400, message: "Giáo viên không hợp lệ" };
  const conflict = await findConflict({
    semesterId: d.semesterId, teacherId: d.teacherId, slots: cleanSlots(d.slots), excludeId,
  });
  if (conflict) return { status: 409, message: conflict };
  return null;
}

// Dữ liệu cho các ô chọn trong form
router.get("/options", authorize("ADMIN"), async (req, res) => {
  const [courses, teachers, semesters] = await Promise.all([
    prisma.course.findMany({ select: { id: true, code: true, name: true }, orderBy: { code: "asc" } }),
    prisma.user.findMany({
      where: { role: "TEACHER", isActive: true },
      select: { id: true, username: true, fullName: true },
      orderBy: { fullName: "asc" },
    }),
    prisma.semester.findMany({
      select: { id: true, name: true, isOpen: true }, orderBy: { startDate: "desc" },
    }),
  ]);
  res.json({ courses, teachers, semesters });
});

router.get("/timetable", authorize("TEACHER", "STUDENT"), async (req, res) => {
  const semesterId = Number(req.query.semesterId);
  if (!semesterId) return res.status(400).json({ message: "Chọn học kỳ" });
  const where = { semesterId };
  if (req.user.role === "TEACHER") where.teacherId = req.user.id;
  else where.enrollments = { some: { studentId: req.user.id } };
  const items = await prisma.class.findMany({ where, include, orderBy: { code: "asc" } });
  res.json(items.map(toDto));
});

// Danh sách theo quyền: quản trị viên thấy tất cả, giáo viên thấy lớp mình dạy, sinh viên thấy lớp đã đăng ký
router.get("/", async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(100, Number(req.query.pageSize) || 10);
  const search = String(req.query.search || "").trim();
  const semesterId = Number(req.query.semesterId) || undefined;

  const where = {};
  if (req.user.role === "TEACHER") where.teacherId = req.user.id;
  if (req.user.role === "STUDENT") where.enrollments = { some: { studentId: req.user.id } };
  if (semesterId) where.semesterId = semesterId;
  if (search) {
    const contains = { contains: search, mode: "insensitive" };
    where.OR = [
      { code: contains },
      { course: { name: contains } },
      { course: { code: contains } },
      { teacher: { fullName: contains } },
    ];
  }

  const [total, items] = await Promise.all([
    prisma.class.count({ where }),
    prisma.class.findMany({
      where, include, orderBy: [{ semesterId: "desc" }, { code: "asc" }],
      skip: (page - 1) * pageSize, take: pageSize,
    }),
  ]);
  res.json({ items: items.map(toDto), total });
});

router.post("/", authorize("ADMIN"), async (req, res) => {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed);
  const d = parsed.data;
  const invalid = await validate(d);
  if (invalid) return res.status(invalid.status).json({ message: invalid.message });
  try {
    const { slots, ...rest } = d;
    const c = await prisma.class.create({
      data: { ...rest, slots: { create: cleanSlots(slots) } }, include,
    });
    res.status(201).json(toDto(c));
  } catch (err) {
    handleDbError(err, res, msgs);
  }
});

router.put("/:id", authorize("ADMIN"), async (req, res) => {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed);
  const id = Number(req.params.id);
  const d = parsed.data;

  const enrolled = await prisma.enrollment.count({ where: { classId: id } });
  if (d.capacity < enrolled)
    return res.status(400).json({ message: `Lớp đã có ${enrolled} sinh viên, sĩ số tối đa không thể nhỏ hơn` });

  const invalid = await validate(d, id);
  if (invalid) return res.status(invalid.status).json({ message: invalid.message });
  try {
    const { slots, ...rest } = d;
    const c = await prisma.class.update({
      where: { id },
      data: { ...rest, slots: { deleteMany: {}, create: cleanSlots(slots) } },
      include,
    });
    res.json(toDto(c));
  } catch (err) {
    handleDbError(err, res, msgs);
  }
});

router.delete("/:id", authorize("ADMIN"), async (req, res) => {
  const id = Number(req.params.id);
  const enrolled = await prisma.enrollment.count({ where: { classId: id } });
  if (enrolled)
    return res.status(409).json({ message: `Lớp đã có ${enrolled} sinh viên đăng ký, không thể xóa` });

  const docs = await prisma.document.findMany({ where: { classId: id }, select: { path: true } });
  try {
    await prisma.class.delete({ where: { id } });
    await removeStored(docs.map((d) => d.path));
    res.json({ message: "Đã xóa lớp môn học" });
  } catch (err) {
    handleDbError(err, res);
  }
});

/* ---------- Nhập từ Excel ---------- */
router.get("/import-template", authorize("ADMIN"), (req, res) =>
  sendTemplate(res, {
    filename: "mau-nhap-lop-mon-hoc.xlsx",
    headers: ["Mã lớp", "Mã môn", "Học kỳ", "Tài khoản giáo viên", "Sĩ số tối đa", "Lịch học"],
    widths: [16, 14, 22, 20, 14, 44],
    guide: [
      ["Cột", "Quy định"],
      ["Mã lớp", "Bắt buộc, không trùng"],
      ["Mã môn", "Bắt buộc, phải là mã môn đã tạo"],
      ["Học kỳ", "Bắt buộc, ghi đúng tên học kỳ đã tạo"],
      ["Tài khoản giáo viên", "Bắt buộc, tài khoản của một giáo viên"],
      ["Sĩ số tối đa", "Không bắt buộc, từ 1 đến 500, để trống là 60"],
      ["Lịch học", `Bắt buộc. Mỗi buổi ghi dạng thứ:tiết đầu-tiết cuối:phòng, các buổi cách nhau dấu chấm phẩy. Thứ 8 là Chủ nhật, tiết từ 1 đến ${MAX_PERIOD}`],
      [],
      ["Ví dụ", "IT3090-01 | IT3090 | HK1 2026-2027 | gv001 | 60 | 2:1-3:A101; 4:7-9:B202"],
    ],
  })
);

router.post("/import", authorize("ADMIN"), uploadExcel, async (req, res) => {
  let rows;
  try {
    rows = await readSheet(req.file.buffer, 6);
  } catch {
    return res.status(400).json({ message: "Không đọc được file. Hãy dùng đúng file mẫu (.xlsx)" });
  }
  if (!rows.length) return res.status(400).json({ message: "File không có dòng dữ liệu nào" });
  if (rows.length > 500) return res.status(400).json({ message: "Mỗi lần nhập tối đa 500 dòng" });

  const [courses, semesters, teachers, classes] = await Promise.all([
    prisma.course.findMany({ select: { id: true, code: true } }),
    prisma.semester.findMany({ select: { id: true, name: true } }),
    prisma.user.findMany({ where: { role: "TEACHER" }, select: { id: true, username: true } }),
    prisma.class.findMany({ select: { code: true } }),
  ]);
  const courseByCode = new Map(courses.map((c) => [c.code.toLowerCase(), c.id]));
  const semesterByName = new Map(semesters.map((s) => [s.name.toLowerCase(), s.id]));
  const teacherByName = new Map(teachers.map((t) => [t.username.toLowerCase(), t.id]));
  const usedCodes = new Set(classes.map((c) => c.code.toLowerCase()));

  const errors = [];
  let imported = 0;

  for (const { rowNumber, values } of rows) {
    const [code, courseCode, semesterName, teacherName, capacityText, scheduleText] =
      values.map((v) => (v instanceof Date ? "" : v));
    const capacity = capacityText === "" ? 60 : Number(capacityText);
    const courseId = courseByCode.get(courseCode.toLowerCase());
    const semesterId = semesterByName.get(semesterName.toLowerCase());
    const teacherId = teacherByName.get(teacherName.toLowerCase());
    const { slots, error: scheduleError } = parseSchedule(scheduleText);

    let problem =
      !code ? "Thiếu mã lớp"
      : usedCodes.has(code.toLowerCase()) ? `Mã lớp "${code}" đã tồn tại hoặc bị lặp trong file`
      : courseId == null ? `Không có môn học mã "${courseCode}"`
      : semesterId == null ? `Không có học kỳ "${semesterName}"`
      : teacherId == null ? `Không có giáo viên tài khoản "${teacherName}"`
      : !Number.isInteger(capacity) || capacity < 1 || capacity > 500 ? "Sĩ số phải là số nguyên từ 1 đến 500"
      : scheduleError || (slots && checkSlots(slots)) || null;

    if (!problem)
      problem = await findConflict({ semesterId, teacherId, slots });

    if (problem) {
      errors.push({ row: rowNumber, message: problem });
      continue;
    }
    // Tạo lần lượt để các dòng sau được kiểm tra trùng lịch với dòng trước
    await prisma.class.create({
      data: { code, courseId, semesterId, teacherId, capacity, slots: { create: slots } },
    });
    usedCodes.add(code.toLowerCase());
    imported++;
  }

  res.json({ imported, failed: errors.length, errors });
});
router.get("/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ message: "Lớp không hợp lệ" });
  const c = await prisma.class.findUnique({ where: { id }, include });
  if (!c) return res.status(404).json({ message: "Không tìm thấy lớp" });
  if (!(await canAccessClass(req.user, c)))
    return res.status(403).json({ message: "Bạn không thuộc lớp này" });
  res.json(toDto(c));
});

export default router;