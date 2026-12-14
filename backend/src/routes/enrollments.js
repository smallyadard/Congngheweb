import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { HttpError, handleDbError } from "../lib/http.js";
import { overlap, dayName } from "../lib/classRules.js";

const router = Router();
router.use(authenticate, authorize("STUDENT"));

const include = {
  course: { select: { id: true, code: true, name: true, credits: true } },
  teacher: { select: { id: true, fullName: true } },
  slots: { orderBy: [{ dayOfWeek: "asc" }, { startPeriod: "asc" }] },
  _count: { select: { enrollments: true } },
};

// Lớp đầu tiên trong danh sách `mine` có buổi học trùng với `slots`
const findClash = (slots, mine) =>
  mine.find((m) => m.slots.some((a) => slots.some((b) => overlap(a, b))));

// Các lớp chưa đăng ký của một học kỳ đang mở, kèm trạng thái có đăng ký được hay không
router.get("/available", async (req, res) => {
  const studentId = req.user.id;
  const semesterId = Number(req.query.semesterId);
  if (!semesterId) return res.status(400).json({ message: "Chọn học kỳ" });

  const semester = await prisma.semester.findUnique({ where: { id: semesterId } });
  if (!semester?.isOpen) return res.status(409).json({ message: "Học kỳ này chưa mở đăng ký" });

  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(50, Number(req.query.pageSize) || 8);
  const search = String(req.query.search || "").trim();

  const where = { semesterId, enrollments: { none: { studentId } } };
  if (search) {
    const contains = { contains: search, mode: "insensitive" };
    where.OR = [{ code: contains }, { course: { name: contains } }, { course: { code: contains } }];
  }

  const [mine, total, items] = await Promise.all([
    prisma.class.findMany({
      where: { semesterId, enrollments: { some: { studentId } } },
      select: { code: true, courseId: true, slots: true },
    }),
    prisma.class.count({ where }),
    prisma.class.findMany({
      where, include, orderBy: { code: "asc" }, skip: (page - 1) * pageSize, take: pageSize,
    }),
  ]);

  res.json({
    total,
    items: items.map(({ _count, ...c }) => {
      const sameCourse = mine.find((m) => m.courseId === c.courseId);
      const clash = findClash(c.slots, mine);
      const blocked = sameCourse
        ? { reason: "same_course", with: sameCourse.code }
        : clash
        ? { reason: "conflict", with: clash.code }
        : _count.enrollments >= c.capacity
        ? { reason: "full" }
        : null;
      return { ...c, enrolled: _count.enrollments, blocked };
    }),
  });
});

// Đăng ký
router.post("/", async (req, res) => {
  const studentId = req.user.id;
  const classId = Number(req.body.classId);
  if (!Number.isInteger(classId)) return res.status(400).json({ message: "Lớp không hợp lệ" });

  try {
    await prisma.$transaction(async (tx) => {
      // Khóa dòng của lớp để hai sinh viên đăng ký cùng lúc không làm vượt sĩ số
      await tx.$queryRaw`SELECT id FROM "Class" WHERE id = ${classId} FOR UPDATE`;

      const cls = await tx.class.findUnique({
        where: { id: classId },
        include: {
          semester: true, course: true, slots: true,
          _count: { select: { enrollments: true } },
        },
      });
      if (!cls) throw new HttpError(404, "Không tìm thấy lớp");
      if (!cls.semester.isOpen) throw new HttpError(409, "Học kỳ này chưa mở đăng ký");

      const mine = await tx.class.findMany({
        where: { semesterId: cls.semesterId, enrollments: { some: { studentId } } },
        select: { id: true, code: true, courseId: true, slots: true },
      });
      if (mine.some((m) => m.id === classId))
        throw new HttpError(409, "Bạn đã đăng ký lớp này");

      const sameCourse = mine.find((m) => m.courseId === cls.courseId);
      if (sameCourse)
        throw new HttpError(409, `Bạn đã đăng ký môn ${cls.course.name} ở lớp ${sameCourse.code}`);

      const clash = findClash(cls.slots, mine);
      if (clash) {
        const a = cls.slots.find((s) => clash.slots.some((b) => overlap(s, b)));
        throw new HttpError(409, `Lớp này trùng giờ với lớp ${clash.code} vào ${dayName(a.dayOfWeek)}`);
      }

      if (cls._count.enrollments >= cls.capacity)
        throw new HttpError(409, "Lớp đã đủ sĩ số");

      await tx.enrollment.create({ data: { studentId, classId } });
    });
    res.status(201).json({ message: "Đã đăng ký lớp" });
  } catch (err) {
    if (err instanceof HttpError) return res.status(err.status).json({ message: err.message });
    handleDbError(err, res, { duplicate: "Bạn đã đăng ký lớp này" });
  }
});

// Hủy đăng ký
router.delete("/:classId", async (req, res) => {
  const studentId = req.user.id;
  const classId = Number(req.params.classId);

  const enrollment = await prisma.enrollment.findUnique({
    where: { studentId_classId: { studentId, classId } },
    include: { class: { include: { semester: true } } },
  });
  if (!enrollment) return res.status(404).json({ message: "Bạn chưa đăng ký lớp này" });
  if (!enrollment.class.semester.isOpen)
    return res.status(409).json({ message: "Học kỳ đã đóng đăng ký, không thể hủy" });

  const graded = await prisma.grade.count({ where: { studentId, component: { classId } } });
  if (graded)
    return res.status(409).json({ message: "Lớp đã có điểm, không thể hủy đăng ký" });

  await prisma.enrollment.delete({
    where: { studentId_classId: { studentId, classId } },
  });
  res.json({ message: "Đã hủy đăng ký" });
});

export default router;