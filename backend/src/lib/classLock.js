import { prisma } from "./prisma.js";

// Chạy fn trong một transaction và khóa dòng của lớp,
// để các thao tác đồng thời trên cùng một lớp (thêm sinh viên, đổi trọng số) xếp hàng lần lượt.
export const withClassLock = (classId, fn) =>
  prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Class" WHERE id = ${classId} FOR UPDATE`;
    return fn(tx);
  });