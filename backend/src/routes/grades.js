import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { classAccess, managersOnly } from "../middleware/classAccess.js";
import { HttpError, badRequest } from "../lib/http.js";
import { withClassLock } from "../lib/classLock.js";
import { PASS_SCORE, classStats, isFullWeight, round2, summarize } from "../lib/gradeCalc.js";
import { loadClassGrades, loadComponents } from "../lib/classGrades.js";

const router = Router({ mergeParams: true });

const managers = [authenticate, classAccess, managersOnly];
const sumWeight = (cs) => round2(cs.reduce((s, c) => s + c.weight, 0));

/* ---------- Cột điểm ---------- */
const componentSchema = z.object({
  name: z.string().trim().min(1, "Nhập tên cột điểm").max(60, "Tên cột điểm tối đa 60 ký tự"),
  weight: z.number("Nhập trọng số").gt(0, "Trọng số phải lớn hơn 0").max(100, "Trọng số tối đa 100"),
});

async function saveComponent(req, res, id) {
  const parsed = componentSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed);
  const { name, weight } = parsed.data;
  const classId = req.cls.id;

  const saved = await withClassLock(classId, async (tx) => {
    if (id && !(await tx.gradeComponent.findFirst({ where: { id, classId } })))
      throw new HttpError(404, "Không tìm thấy cột điểm");

    const others = await tx.gradeComponent.findMany({
      where: { classId, ...(id ? { id: { not: id } } : {}) },
    });
    if (others.some((o) => o.name.toLowerCase() === name.toLowerCase()))
      throw new HttpError(409, "Tên cột điểm đã tồn tại trong lớp");

    const used = sumWeight(others);
    if (used + weight > 100.005)
      throw new HttpError(409, `Tổng trọng số vượt quá 100%. Các cột khác đã dùng ${used}%, còn lại tối đa ${round2(100 - used)}%`);

    const select = { id: true, name: true, weight: true };
    return id
      ? tx.gradeComponent.update({ where: { id }, data: { name, weight }, select })
      : tx.gradeComponent.create({ data: { classId, name, weight }, select });
  });
  res.status(id ? 200 : 201).json(saved);
}

router.post("/grade-components", managers, (req, res) => saveComponent(req, res, null));

router.put("/grade-components/:id", managers, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ message: "Cột điểm không hợp lệ" });
  return saveComponent(req, res, id);
});

router.delete("/grade-components/:id", managers, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ message: "Cột điểm không hợp lệ" });
  const comp = await prisma.gradeComponent.findFirst({
    where: { id, classId: req.cls.id },
    include: { _count: { select: { grades: true } } },
  });
  if (!comp) return res.status(404).json({ message: "Không tìm thấy cột điểm" });

  await prisma.gradeComponent.delete({ where: { id } });
  const n = comp._count.grades;
  res.json({ message: n ? `Đã xóa cột điểm và ${n} điểm đã nhập` : "Đã xóa cột điểm" });
});

/* ---------- Bảng điểm cả lớp (có tìm kiếm, phân trang) ---------- */
router.get("/grades", managers, async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(50, Number(req.query.pageSize) || 20);
  const q = String(req.query.search || "").trim().toLowerCase();

  const { components, students } = await loadClassGrades(req.cls.id);
  const list = q
    ? students.filter((s) => s.username.toLowerCase().includes(q) || s.fullName.toLowerCase().includes(q))
    : students;

  res.json({
    components,
    totalWeight: sumWeight(components),
    items: list.slice((page - 1) * pageSize, page * pageSize),
    total: list.length,
  });
});

router.get("/grades/stats", managers, async (req, res) => {
  const { components, students } = await loadClassGrades(req.cls.id);
  res.json(classStats(components, students));
});

/* ---------- Nhập điểm: score = null nghĩa là xóa điểm ---------- */
const scoreSchema = z.object({
  componentId: z.number().int(),
  studentId: z.number().int(),
  score: z.number().min(0, "Điểm từ 0 đến 10").max(10, "Điểm từ 0 đến 10").nullable(),
});

router.put("/grades", managers, async (req, res) => {
  const parsed = scoreSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed);
  const { componentId, studentId, score } = parsed.data;
  const classId = req.cls.id;

  const [comp, enrolled] = await Promise.all([
    prisma.gradeComponent.findFirst({ where: { id: componentId, classId } }),
    prisma.enrollment.findUnique({ where: { studentId_classId: { studentId, classId } } }),
  ]);
  if (!comp) return res.status(404).json({ message: "Không tìm thấy cột điểm" });
  if (!enrolled) return res.status(404).json({ message: "Sinh viên không thuộc lớp này" });

  if (score === null) {
    await prisma.grade.deleteMany({ where: { componentId, studentId } });
  } else {
    await prisma.grade.upsert({
      where: { componentId_studentId: { componentId, studentId } },
      create: { componentId, studentId, score: round2(score) },
      update: { score: round2(score) },
    });
  }

  // Trả về dòng điểm mới của sinh viên để giao diện cập nhật ngay
  const [components, grades] = await Promise.all([
    loadComponents(classId),
    prisma.grade.findMany({
      where: { studentId, component: { classId } }, select: { componentId: true, score: true },
    }),
  ]);
  const scores = Object.fromEntries(grades.map((g) => [g.componentId, g.score]));
  const { total, complete } = summarize(components, (id) => scores[id]);
  res.json({ studentId, scores, total, complete });
});

/* ---------- Điểm của chính sinh viên trong lớp ---------- */
router.get("/my-grades", authenticate, authorize("STUDENT"), classAccess, async (req, res) => {
  const [components, grades] = await Promise.all([
    loadComponents(req.cls.id),
    prisma.grade.findMany({
      where: { studentId: req.user.id, component: { classId: req.cls.id } },
      select: { componentId: true, score: true },
    }),
  ]);
  const scores = Object.fromEntries(grades.map((g) => [g.componentId, g.score]));
  const { total, complete, graded } = summarize(components, (id) => scores[id]);
  const totalWeight = sumWeight(components);

  res.json({
    components: components.map((c) => ({ ...c, score: scores[c.id] ?? null })),
    total, complete, graded, totalWeight,
    weightOk: isFullWeight(totalWeight),
    passScore: PASS_SCORE,
  });
});

export default router;