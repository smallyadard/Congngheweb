import { prisma } from "./prisma.js";
import { summarize } from "./gradeCalc.js";

export const loadComponents = (classId) =>
  prisma.gradeComponent.findMany({
    where: { classId }, orderBy: { id: "asc" }, select: { id: true, name: true, weight: true },
  });

// Toàn bộ sinh viên của lớp kèm điểm từng cột và điểm tổng kết
export async function loadClassGrades(classId) {
  const [components, enrollments, grades] = await Promise.all([
    loadComponents(classId),
    prisma.enrollment.findMany({
      where: { classId },
      select: { student: { select: { id: true, username: true, fullName: true } } },
      orderBy: { student: { username: "asc" } },
    }),
    prisma.grade.findMany({
      where: { component: { classId } }, select: { componentId: true, studentId: true, score: true },
    }),
  ]);

  const byStudent = new Map();
  for (const g of grades) {
    if (!byStudent.has(g.studentId)) byStudent.set(g.studentId, {});
    byStudent.get(g.studentId)[g.componentId] = g.score;
  }

  const students = enrollments.map(({ student }) => {
    const scores = byStudent.get(student.id) ?? {};
    const { total, complete } = summarize(components, (id) => scores[id]);
    return { ...student, scores, total, complete };
  });
  return { components, students };
}