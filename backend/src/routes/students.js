import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { authenticate } from "../middleware/auth.js";
import { classAccess, managersOnly } from "../middleware/classAccess.js";
import { badRequest } from "../lib/http.js";
import { overlap } from "../lib/classRules.js";
import { withClassLock } from "../lib/classLock.js";
import { createNotification } from "../lib/notify.js";

const router = Router({ mergeParams: true });
router.use(authenticate, classAccess);

const userSearch = (search) => {
  const contains = { contains: search, mode: "insensitive" };
  return { OR: [{ username: contains }, { fullName: contains }] };
};

// Danh sách sinh viên. Quản trị viên và giáo viên của lớp thấy đầy đủ, sinh viên chỉ thấy tên bạn cùng lớp
router.get("/", async (req, res) => {
  const classId = req.cls.id;
  const manager = req.cls.isManager;
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(50, Number(req.query.pageSize) || 20);
  const search = String(req.query.search || "").trim();

  const where = { classId };
  if (search) where.student = userSearch(search);

  const select = manager
    ? {
        createdAt: true,
        student: {
          select: {
            id: true, username: true, fullName: true, email: true, phone: true,
            dob: true, address: true, isActive: true,
            faculty: { select: { id: true, name: true } },
            trainingSystem: { select: { id: true, name: true } },
          },
        },
      }
    : { student: { select: { id: true, fullName: true } } };

  const [total, enrolled, cls, rows] = await Promise.all([
    prisma.enrollment.count({ where }),
    prisma.enrollment.count({ where: { classId } }),
    prisma.class.findUnique({ where: { id: classId }, select: { capacity: true } }),
    prisma.enrollment.findMany({
      where, select, orderBy: { student: { username: "asc" } },
      skip: (page - 1) * pageSize, take: pageSize,
    }),
  ]);

  let gradeCounts = new Map();
  if (manager && rows.length) {
    const g = await prisma.grade.groupBy({
      by: ["studentId"],
      where: { studentId: { in: rows.map((r) => r.student.id) }, component: { classId } },
      _count: { _all: true },
    });
    gradeCounts = new Map(g.map((x) => [x.studentId, x._count._all]));
  }

  res.json({
    total, enrolled, capacity: cls.capacity,
    items: rows.map((r) => ({
      ...r.student,
      ...(manager ? { enrolledAt: r.createdAt, gradeCount: gradeCounts.get(r.student.id) ?? 0 } : {}),
    })),
  });
});

// Sinh viên có thể thêm vào lớp (đang hoạt động, chưa thuộc lớp)
router.get("/candidates", managersOnly, async (req, res) => {
  const search = String(req.query.search || "").trim();
  const items = await prisma.user.findMany({
    where: {
      role: "STUDENT", isActive: true,
      enrollments: { none: { classId: req.cls.id } },
      ...(search ? userSearch(search) : {}),
    },
    select: { id: true, username: true, fullName: true },
    orderBy: { username: "asc" },
    take: 20,
  });
  res.json(items);
});

const addSchema = z.object({
  studentIds: z.array(z.number().int()).min(1, "Chọn ít nhất một sinh viên").max(100, "Mỗi lần thêm tối đa 100 sinh viên"),
});

router.post("/", managersOnly, async (req, res) => {
  const parsed = addSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed);
  const ids = [...new Set(parsed.data.studentIds)];

  const result = await withClassLock(req.cls.id, async (tx) => {
    const cls = await tx.class.findUnique({
      where: { id: req.cls.id },
      include: {
        course: { select: { name: true } },
        slots: true,
        _count: { select: { enrollments: true } },
      },
    });

    const [students, existing] = await Promise.all([
      tx.user.findMany({
        where: { id: { in: ids }, role: "STUDENT", isActive: true },
        select: { id: true, username: true, fullName: true },
      }),
      // các lớp của những sinh viên này trong cùng học kỳ (gồm cả lớp đang thêm vào)
      tx.enrollment.findMany({
        where: { studentId: { in: ids }, class: { semesterId: cls.semesterId } },
        select: {
          studentId: true,
          class: { select: { id: true, code: true, courseId: true, slots: true } },
        },
      }),
    ]);

    const classesOf = new Map();
    for (const e of existing) {
      if (!classesOf.has(e.studentId)) classesOf.set(e.studentId, []);
      classesOf.get(e.studentId).push(e.class);
    }

    const errors = [];
    const toAdd = [];
    let count = cls._count.enrollments;

    const known = new Set(students.map((s) => s.id));
    for (const id of ids)
      if (!known.has(id))
        errors.push({ studentId: id, name: `Sinh viên #${id}`, message: "Không phải sinh viên hợp lệ hoặc tài khoản đã bị khóa" });

    for (const s of students) {
      const mine = classesOf.get(s.id) ?? [];
      const fail = (message) => errors.push({ studentId: s.id, name: `${s.fullName} (${s.username})`, message });

      if (mine.some((m) => m.id === cls.id)) { fail("Đã có trong lớp"); continue; }
      const same = mine.find((m) => m.courseId === cls.courseId);
      if (same) { fail(`Đã đăng ký môn này ở lớp ${same.code}`); continue; }
      const clash = mine.find((m) => m.slots.some((a) => cls.slots.some((b) => overlap(a, b))));
      if (clash) { fail(`Trùng giờ với lớp ${clash.code}`); continue; }
      if (count >= cls.capacity) { fail("Lớp đã đủ sĩ số"); continue; }

      count++;
      toAdd.push(s);
    }

    if (toAdd.length) {
      await tx.enrollment.createMany({
        data: toAdd.map((s) => ({ studentId: s.id, classId: cls.id })),
      });
      await createNotification(tx, {
        title: `Bạn đã được thêm vào lớp ${cls.code}`,
        content: `${cls.course.name}: bạn đã được thêm vào lớp này.`,
        type: "GENERAL",
        classId: cls.id,
        userIds: toAdd.map((s) => s.id),
      });
    }
    return { added: toAdd.length, failed: errors.length, errors };
  });

  res.json(result);
});

router.delete("/:studentId", managersOnly, async (req, res) => {
  const studentId = Number(req.params.studentId);
  const classId = req.cls.id;
  if (!Number.isInteger(studentId)) return res.status(400).json({ message: "Sinh viên không hợp lệ" });

  const key = { studentId_classId: { studentId, classId } };
  const enrollment = await prisma.enrollment.findUnique({ where: key });
  if (!enrollment) return res.status(404).json({ message: "Sinh viên không thuộc lớp này" });

  const cls = await prisma.class.findUnique({
    where: { id: classId }, select: { code: true, course: { select: { name: true } } },
  });

  const deletedGrades = await prisma.$transaction(async (tx) => {
    const g = await tx.grade.deleteMany({ where: { studentId, component: { classId } } });
    await tx.enrollment.delete({ where: key });
    await createNotification(tx, {
      title: `Bạn đã được xóa khỏi lớp ${cls.code}`,
      content: `${cls.course.name}: bạn không còn thuộc lớp này. Hãy liên hệ giáo viên hoặc quản trị viên nếu có nhầm lẫn.`,
      type: "GENERAL",
      classId: null,
      userIds: [studentId],
    });
    return g.count;
  });

  res.json({
    message: deletedGrades
      ? `Đã xóa sinh viên khỏi lớp cùng ${deletedGrades} điểm đã nhập`
      : "Đã xóa sinh viên khỏi lớp",
  });
});

export default router;