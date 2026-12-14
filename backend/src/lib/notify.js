import { prisma } from "./prisma.js";

// Sinh viên của lớp + giáo viên, trừ người đang thao tác
export async function classMemberIds(classId, teacherId, exceptId) {
  const rows = await prisma.enrollment.findMany({
    where: { classId }, select: { studentId: true },
  });
  return [...new Set([...rows.map((r) => r.studentId), teacherId])].filter((id) => id !== exceptId);
}

// db có thể là prisma hoặc tx trong một transaction
export async function createNotification(db, { title, content, type, classId = null, userIds }) {
  const ids = [...new Set(userIds)];
  if (!ids.length) return null;
  return db.notification.create({
    data: {
      title, content, type, classId,
      recipients: { createMany: { data: ids.map((userId) => ({ userId })) } },
    },
  });
}