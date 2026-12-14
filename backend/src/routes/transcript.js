import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { PASS_SCORE, round2, summarize } from "../lib/gradeCalc.js";

const router = Router();
router.use(authenticate, authorize("STUDENT"));

// Trung bình theo tín chỉ trên các học phần đã tổng kết; tín chỉ đạt chỉ tính học phần từ điểm đạt trở lên
function stat(rows) {
  const done = rows.filter((r) => r.complete);
  const credits = done.reduce((s, r) => s + r.course.credits, 0);
  return {
    counted: done.length,
    average: credits ? round2(done.reduce((s, r) => s + r.total * r.course.credits, 0) / credits) : null,
    earnedCredits: rows.filter((r) => r.passed).reduce((s, r) => s + r.course.credits, 0),
  };
}

router.get("/", async (req, res) => {
  const studentId = req.user.id;
  const [enrollments, grades] = await Promise.all([
    prisma.enrollment.findMany({
      where: { studentId },
      select: {
        class: {
          select: {
            id: true, code: true,
            course: { select: { code: true, name: true, credits: true } },
            semester: { select: { id: true, name: true, startDate: true, endDate: true } },
            components: { select: { id: true, weight: true } },
          },
        },
      },
    }),
    prisma.grade.findMany({ where: { studentId }, select: { componentId: true, score: true } }),
  ]);

  const scoreOf = new Map(grades.map((g) => [g.componentId, g.score]));
  const bySemester = new Map();
  const all = [];

  for (const { class: c } of enrollments) {
    const { total, complete, graded } = summarize(c.components, (id) => scoreOf.get(id));
    const row = {
      id: c.id, code: c.code, course: c.course,
      total, complete, graded,
      componentCount: c.components.length,
      passed: complete && total >= PASS_SCORE,
    };
    all.push(row);
    if (!bySemester.has(c.semester.id)) bySemester.set(c.semester.id, { ...c.semester, classes: [] });
    bySemester.get(c.semester.id).classes.push(row);
  }

  const semesters = [...bySemester.values()]
    .sort((a, b) => new Date(b.startDate) - new Date(a.startDate))
    .map((s) => ({
      ...s,
      classes: s.classes.sort((a, b) => a.code.localeCompare(b.code)),
      ...stat(s.classes),
    }));

  res.json({ passScore: PASS_SCORE, semesters, overall: { ...stat(all), classCount: all.length } });
});

export default router;