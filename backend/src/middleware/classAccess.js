import { prisma } from "../lib/prisma.js";

export async function canAccessClass(user, cls) {
  if (user.role === "ADMIN") return true;
  if (user.role === "TEACHER") return cls.teacherId === user.id;
  const enrolled = await prisma.enrollment.count({
    where: { classId: cls.id, studentId: user.id },
  });
  return enrolled > 0;
}

// Dùng cho các route dạng /classes/:classId/...
export async function classAccess(req, res, next) {
  const id = Number(req.params.classId);
  if (!Number.isInteger(id)) return res.status(400).json({ message: "Lớp không hợp lệ" });

  const cls = await prisma.class.findUnique({
    where: { id },
    select: { id: true, code: true, teacherId: true },
  });
  if (!cls) return res.status(404).json({ message: "Không tìm thấy lớp" });
  if (!(await canAccessClass(req.user, cls)))
    return res.status(403).json({ message: "Bạn không thuộc lớp này" });

  req.cls = { ...cls, isManager: req.user.role === "ADMIN" || cls.teacherId === req.user.id };
  next();
}

export const managersOnly = (req, res, next) =>
  req.cls.isManager
    ? next()
    : res.status(403).json({ message: "Chỉ giáo viên của lớp mới có quyền này" });