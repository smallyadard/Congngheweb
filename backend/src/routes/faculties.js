import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { badRequest, handleDbError } from "../lib/http.js";

const router = Router();
router.use(authenticate);

const include = {
  systems: { include: { trainingSystem: { select: { id: true, name: true } } } },
  _count: { select: { users: { where: { role: "STUDENT" } } } },
};
const toDto = (f) => ({
  id: f.id,
  code: f.code,
  name: f.name,
  description: f.description,
  studentCount: f._count.users,
  trainingSystems: f.systems.map((s) => s.trainingSystem),
});

const schema = z.object({
  code: z.string().trim().min(1, "Nhập mã khoa"),
  name: z.string().trim().min(1, "Nhập tên khoa"),
  description: z.string().trim().optional().nullable(),
  trainingSystemIds: z.array(z.number().int()).default([]),
});
const msgs = {
  duplicate: "Mã khoa đã tồn tại",
  inUse: "Hệ đào tạo được chọn không hợp lệ",
};

const links = (ids) => ({ create: ids.map((id) => ({ trainingSystemId: id })) });

router.get("/", async (req, res) => {
  const search = String(req.query.search || "").trim();
  const contains = { contains: search, mode: "insensitive" };
  const where = search
    ? {
        OR: [
          { name: contains },
          { code: contains },
          { systems: { some: { trainingSystem: { name: contains } } } },
        ],
      }
    : {};
  const items = await prisma.faculty.findMany({ where, include, orderBy: { code: "asc" } });
  res.json(items.map(toDto));
});

router.post("/", authorize("ADMIN"), async (req, res) => {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed);
  const { trainingSystemIds, description, ...rest } = parsed.data;
  try {
    const f = await prisma.faculty.create({
      data: { ...rest, description: description || null, systems: links(trainingSystemIds) },
      include,
    });
    res.status(201).json(toDto(f));
  } catch (err) {
    handleDbError(err, res, msgs);
  }
});

router.put("/:id", authorize("ADMIN"), async (req, res) => {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed);
  const id = Number(req.params.id);
  const { trainingSystemIds, description, ...rest } = parsed.data;
  try {
    const f = await prisma.$transaction(async (tx) => {
      await tx.facultyTrainingSystem.deleteMany({ where: { facultyId: id } });
      return tx.faculty.update({
        where: { id },
        data: { ...rest, description: description || null, systems: links(trainingSystemIds) },
        include,
      });
    });
    res.json(toDto(f));
  } catch (err) {
    handleDbError(err, res, msgs);
  }
});

router.delete("/:id", authorize("ADMIN"), async (req, res) => {
  const id = Number(req.params.id);
  const used = await prisma.user.count({ where: { facultyId: id } });
  if (used)
    return res.status(409).json({
      message: `Khoa còn ${used} người dùng, hãy chuyển họ sang khoa khác trước khi xóa`,
    });
  try {
    await prisma.faculty.delete({ where: { id } });
    res.json({ message: "Đã xóa khoa" });
  } catch (err) {
    handleDbError(err, res);
  }
});

export default router;