import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { badRequest, handleDbError } from "../lib/http.js";
import { classMemberIds, createNotification } from "../lib/notify.js";

const router = Router();
router.use(authenticate);

const TYPES = ["GENERAL", "POST", "COMMENT", "CANCEL", "MAKEUP"];
const classInfo = { select: { id: true, code: true, course: { select: { name: true } } } };

const localDate = (s, time) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s ?? "")) return null;
  const d = new Date(`${s}${time}`);
  return Number.isNaN(d.getTime()) ? null : d;
};

const toDto = ({ recipients, _count, ...n }) => ({
  ...n,
  isRead: recipients ? recipients[0]?.isRead ?? true : true,
  recipientCount: _count?.recipients ?? null,
});

/* ---------- Dành cho giáo viên và sinh viên ---------- */
router.get("/unread-count", authorize("TEACHER", "STUDENT"), async (req, res) => {
  const count = await prisma.notificationRecipient.count({
    where: { userId: req.user.id, isRead: false },
  });
  res.json({ count });
});

router.post("/read-all", authorize("TEACHER", "STUDENT"), async (req, res) => {
  await prisma.notificationRecipient.updateMany({
    where: { userId: req.user.id, isRead: false }, data: { isRead: true },
  });
  res.json({ message: "Đã đánh dấu tất cả là đã đọc" });
});

router.patch("/:id/read", authorize("TEACHER", "STUDENT"), async (req, res) => {
  await prisma.notificationRecipient.updateMany({
    where: { notificationId: Number(req.params.id), userId: req.user.id },
    data: { isRead: true },
  });
  res.json({ ok: true });
});

/* ---------- Danh sách: quản trị viên thấy tất cả, người khác thấy thông báo gửi cho mình ---------- */
router.get("/", async (req, res) => {
  const isAdmin = req.user.role === "ADMIN";
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(50, Number(req.query.pageSize) || 10);
  const search = String(req.query.search || "").trim();
  const { type, unread } = req.query;
  const from = localDate(req.query.from, "T00:00:00");
  const to = localDate(req.query.to, "T23:59:59.999");

  const and = [];
  if (!isAdmin) and.push({ recipients: { some: { userId: req.user.id } } });
  if (!isAdmin && unread === "true")
    and.push({ recipients: { some: { userId: req.user.id, isRead: false } } });
  if (search) {
    const contains = { contains: search, mode: "insensitive" };
    and.push({ OR: [{ title: contains }, { content: contains }] });
  }
  if (TYPES.includes(type)) and.push({ type });
  if (from) and.push({ createdAt: { gte: from } });
  if (to) and.push({ createdAt: { lte: to } });

  const where = and.length ? { AND: and } : {};
  const include = isAdmin
    ? { class: classInfo, _count: { select: { recipients: true } } }
    : { class: classInfo, recipients: { where: { userId: req.user.id }, select: { isRead: true } } };

  const [total, items] = await Promise.all([
    prisma.notification.count({ where }),
    prisma.notification.findMany({
      where, include, orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize, take: pageSize,
    }),
  ]);
  res.json({ items: items.map(toDto), total });
});

/* ---------- Quản trị viên: tạo, sửa, xóa ---------- */
const createSchema = z.object({
  title: z.string().trim().min(1, "Nhập tiêu đề").max(150, "Tiêu đề tối đa 150 ký tự"),
  content: z.string().trim().min(1, "Nhập nội dung").max(5000, "Nội dung tối đa 5000 ký tự"),
  audience: z.enum(["ALL", "TEACHER", "STUDENT", "CLASS"]),
  classId: z.number().int().optional().nullable(),
});
const updateSchema = createSchema.pick({ title: true, content: true });

router.post("/", authorize("ADMIN"), async (req, res) => {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed);
  const { title, content, audience, classId } = parsed.data;

  let userIds;
  if (audience === "CLASS") {
    if (!classId) return res.status(400).json({ message: "Chọn lớp nhận thông báo" });
    const cls = await prisma.class.findUnique({
      where: { id: classId }, select: { teacherId: true },
    });
    if (!cls) return res.status(404).json({ message: "Không tìm thấy lớp" });
    userIds = await classMemberIds(classId, cls.teacherId);
  } else {
    const roles = audience === "ALL" ? ["TEACHER", "STUDENT"] : [audience];
    const users = await prisma.user.findMany({
      where: { role: { in: roles }, isActive: true }, select: { id: true },
    });
    userIds = users.map((u) => u.id);
  }
  if (!userIds.length)
    return res.status(400).json({ message: "Không có người nhận phù hợp" });

  const n = await createNotification(prisma, {
    title, content, type: "GENERAL",
    classId: audience === "CLASS" ? classId : null,
    userIds,
  });
  res.status(201).json({ id: n.id, recipientCount: userIds.length });
});

router.put("/:id", authorize("ADMIN"), async (req, res) => {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed);
  const id = Number(req.params.id);

  const n = await prisma.notification.findUnique({ where: { id }, select: { type: true } });
  if (!n) return res.status(404).json({ message: "Không tìm thấy thông báo" });
  if (n.type !== "GENERAL")
    return res.status(409).json({ message: "Thông báo tự động không thể sửa, hãy xóa nếu không còn phù hợp" });

  await prisma.notification.update({ where: { id }, data: parsed.data });
  res.json({ message: "Đã lưu thay đổi" });
});

router.delete("/:id", authorize("ADMIN"), async (req, res) => {
  try {
    await prisma.notification.delete({ where: { id: Number(req.params.id) } });
    res.json({ message: "Đã xóa thông báo" });
  } catch (err) {
    handleDbError(err, res);
  }
});

export default router;