import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { authenticate, authorize } from "../middleware/auth.js";

const router = Router();
router.use(authenticate, authorize("ADMIN"));

router.get("/", async (req, res) => {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const activeStudents = { role: "STUDENT", isActive: true };

  const [
    students, teachers, courses, faculties, systems, classes,
    locked, noFaculty, facultyList, byFaculty, recentUsers, current,
  ] = await Promise.all([
    prisma.user.count({ where: activeStudents }),
    prisma.user.count({ where: { role: "TEACHER", isActive: true } }),
    prisma.course.count(),
    prisma.faculty.count(),
    prisma.trainingSystem.count(),
    prisma.class.count(),
    prisma.user.count({ where: { isActive: false } }),
    prisma.user.count({ where: { ...activeStudents, facultyId: null } }),
    prisma.faculty.findMany({ select: { id: true, name: true } }),
    prisma.user.groupBy({ by: ["facultyId"], where: activeStudents, _count: { _all: true } }),
    prisma.user.findMany({
      orderBy: { id: "desc" }, take: 5,
      select: { id: true, username: true, fullName: true, role: true, createdAt: true },
    }),
    prisma.semester.findFirst({
      where: { startDate: { lte: now }, endDate: { gte: today } }, orderBy: { startDate: "desc" },
    }),
  ]);

  // Học kỳ đang diễn ra; không có thì lấy học kỳ mới nhất
  const sem = current ?? (await prisma.semester.findFirst({ orderBy: { startDate: "desc" } }));
  let semester = null;
  let emptyClasses = 0;

  if (sem) {
    const list = await prisma.class.findMany({
      where: { semesterId: sem.id },
      select: {
        id: true, code: true, capacity: true,
        course: { select: { name: true } },
        teacher: { select: { fullName: true } },
        _count: { select: { enrollments: true } },
      },
    });
    const rows = list.map((c) => ({
      id: c.id, code: c.code, courseName: c.course.name, teacherName: c.teacher.fullName,
      enrolled: c._count.enrollments, capacity: c.capacity,
    }));
    const enrolled = rows.reduce((s, r) => s + r.enrolled, 0);
    const capacity = rows.reduce((s, r) => s + r.capacity, 0);
    emptyClasses = rows.filter((r) => r.enrolled === 0).length;

    semester = {
      id: sem.id, name: sem.name, isOpen: sem.isOpen,
      startDate: sem.startDate, endDate: sem.endDate, isCurrent: Boolean(current),
      classCount: rows.length, enrolled, capacity,
      fillRate: capacity ? Math.round((enrolled / capacity) * 100) : null,
      fullest: rows
        .filter((r) => r.enrolled > 0)
        .sort((a, b) => b.enrolled / b.capacity - a.enrolled / a.capacity)
        .slice(0, 5),
    };
  }

  const countOf = new Map(byFaculty.map((g) => [g.facultyId, g._count._all]));
  const studentsByFaculty = facultyList.map((f) => ({ name: f.name, count: countOf.get(f.id) ?? 0 }));
  if (countOf.get(null)) studentsByFaculty.push({ name: "Chưa gán khoa", count: countOf.get(null) });
  studentsByFaculty.sort((a, b) => b.count - a.count);

  res.json({
    counts: { students, teachers, faculties, systems, courses, classes },
    attention: { lockedUsers: locked, studentsWithoutFaculty: noFaculty, emptyClasses },
    semester, studentsByFaculty, recentUsers,
  });
});

export default router;