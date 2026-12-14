import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { badRequest, handleDbError } from "../lib/http.js";

const router = Router();
router.use(authenticate);

const include = { _count: { select: { classes: true } } };
const toDto = (s) => ({
  id: s.id, name: s.name, startDate: s.startDate, endDate: s.endDate,
  isOpen: s.isOpen, classCount: s._count.classes,
});

const schema = z
  .object({
    name: z.string().trim().min(1, "Nhập tên học kỳ"),
    startDate: z.string().min(1, "Chọn ngày bắt đầu"),
    endDate: z.string().min(1, "Chọn ngày kết thúc"),
  })
  .refine((d) => new Date(d.endDate) > new Date(d.startDate), {
    message: "Ngày kết thúc phải sau ngày bắt đầu",
  });
const msgs = { duplicate: "Tên học kỳ đã tồn tại" };
const toData = (d) => ({ ...d, startDate: new Date(d.startDate), endDate: new Date(d.endDate) });

router.get("/", async (req, res) => {
  const items = await prisma.semester.findMany({ include, orderBy: { startDate: "desc" } });
  res.json(items.map(toDto));
});

router.post("/", authorize("ADMIN"), async (req, res) => {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed);
  try {
    res.status(201).json(toDto(await prisma.semester.create({ data: toData(parsed.data), include })));
  } catch (err) {
    handleDbError(err, res, msgs);
  }
});

router.put("/:id", authorize("ADMIN"), async (req, res) => {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed);
  try {
    const s = await prisma.semester.update({
      where: { id: Number(req.params.id) }, data: toData(parsed.data), include,
    });
    res.json(toDto(s));
  } catch (err) {
    handleDbError(err, res, msgs);
  }
});

// Đóng / mở đăng ký học phần
router.patch("/:id/status", authorize("ADMIN"), async (req, res) => {
  try {
    const s = await prisma.semester.update({
      where: { id: Number(req.params.id) },
      data: { isOpen: Boolean(req.body.isOpen) },
      include,
    });
    res.json(toDto(s));
  } catch (err) {
    handleDbError(err, res);
  }
});

router.delete("/:id", authorize("ADMIN"), async (req, res) => {
  const id = Number(req.params.id);
  const count = await prisma.class.count({ where: { semesterId: id } });
  if (count)
    return res.status(409).json({ message: `Học kỳ còn ${count} lớp, hãy xóa các lớp trước` });
  try {
    await prisma.semester.delete({ where: { id } });
    res.json({ message: "Đã xóa học kỳ" });
  } catch (err) {
    handleDbError(err, res);
  }
});

export default router;