import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { badRequest, handleDbError } from "../lib/http.js";

const router = Router();
router.use(authenticate);

const include = {
  _count: { select: { faculties: true, users: { where: { role: "STUDENT" } } } },
};
const toDto = (t) => ({
  id: t.id,
  name: t.name,
  facultyCount: t._count.faculties,
  studentCount: t._count.users,
});

const schema = z.object({ name: z.string().trim().min(1, "Nhập tên hệ đào tạo") });
const dup = { duplicate: "Tên hệ đào tạo đã tồn tại" };

router.get("/", async (req, res) => {
  const search = String(req.query.search || "").trim();
  const items = await prisma.trainingSystem.findMany({
    where: search ? { name: { contains: search, mode: "insensitive" } } : {},
    include,
    orderBy: { name: "asc" },
  });
  res.json(items.map(toDto));
});

router.post("/", authorize("ADMIN"), async (req, res) => {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed);
  try {
    const t = await prisma.trainingSystem.create({ data: parsed.data, include });
    res.status(201).json(toDto(t));
  } catch (err) {
    handleDbError(err, res, dup);
  }
});

router.put("/:id", authorize("ADMIN"), async (req, res) => {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed);
  try {
    const t = await prisma.trainingSystem.update({
      where: { id: Number(req.params.id) }, data: parsed.data, include,
    });
    res.json(toDto(t));
  } catch (err) {
    handleDbError(err, res, dup);
  }
});

router.delete("/:id", authorize("ADMIN"), async (req, res) => {
  const id = Number(req.params.id);
  const used = await prisma.user.count({ where: { trainingSystemId: id } });
  if (used)
    return res.status(409).json({
      message: `Hệ đào tạo còn ${used} người dùng, hãy chuyển họ sang hệ khác trước khi xóa`,
    });
  try {
    await prisma.trainingSystem.delete({ where: { id } });
    res.json({ message: "Đã xóa hệ đào tạo" });
  } catch (err) {
    handleDbError(err, res);
  }
});

export default router;