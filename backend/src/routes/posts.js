import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { authenticate } from "../middleware/auth.js";
import { classAccess } from "../middleware/classAccess.js";
import { uploadImages, imageUrl, removeFiles } from "../lib/uploadImages.js";

const router = Router({ mergeParams: true });
router.use(authenticate, classAccess);

const MAX_IMAGES = 5;
const author = { select: { id: true, fullName: true, role: true, avatar: true } };
const include = {
  author,
  comments: { include: { author }, orderBy: { createdAt: "asc" } },
};

const contentSchema = z.string().trim().max(5000, "Nội dung tối đa 5000 ký tự");
const commentSchema = z
  .string().trim().min(1, "Nhập nội dung bình luận").max(2000, "Bình luận tối đa 2000 ký tự");

const excerpt = (s) => (s.length > 120 ? s.slice(0, 117) + "..." : s);

// Lỗi tạo thông báo không được làm hỏng thao tác chính
async function notify({ title, content, type, classId, userIds }) {
  const ids = [...new Set(userIds)];
  if (!ids.length) return;
  try {
    await prisma.notification.create({
      data: {
        title, content, type, classId,
        recipients: { createMany: { data: ids.map((userId) => ({ userId })) } },
      },
    });
  } catch (err) {
    console.error("Không tạo được thông báo:", err);
  }
}

const managersOnly = (req, res, next) =>
  req.cls.isManager
    ? next()
    : res.status(403).json({ message: "Chỉ giáo viên của lớp mới được đăng bài" });

/* ---------- Bài đăng ---------- */
router.get("/", async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(30, Number(req.query.pageSize) || 10);
  const where = { classId: req.cls.id };
  const [total, items] = await Promise.all([
    prisma.post.count({ where }),
    prisma.post.findMany({
      where, include, orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize, take: pageSize,
    }),
  ]);
  res.json({ items, total });
});

router.post("/", managersOnly, uploadImages, async (req, res) => {
  const files = req.files ?? [];
  const fail = async (status, message) => {
    await removeFiles(files.map(imageUrl));
    return res.status(status).json({ message });
  };

  const parsed = contentSchema.safeParse(req.body?.content ?? "");
  if (!parsed.success) return fail(400, parsed.error.issues[0].message);
  if (!parsed.data && !files.length) return fail(400, "Nhập nội dung hoặc chọn ảnh");

  const post = await prisma.post.create({
    data: {
      classId: req.cls.id, authorId: req.user.id,
      content: parsed.data, images: files.map(imageUrl),
    },
    include,
  });

  const [students, cls] = await Promise.all([
    prisma.enrollment.findMany({ where: { classId: req.cls.id }, select: { studentId: true } }),
    prisma.class.findUnique({ where: { id: req.cls.id }, select: { course: { select: { name: true } } } }),
  ]);
  await notify({
    title: `Bài đăng mới trong lớp ${req.cls.code}`,
    content: `${cls.course.name}: ${excerpt(parsed.data || "Đã đăng ảnh")}`,
    type: "POST",
    classId: req.cls.id,
    userIds: students.map((s) => s.studentId).filter((id) => id !== req.user.id),
  });

  res.status(201).json(post);
});

router.put("/:postId", uploadImages, async (req, res) => {
  const files = req.files ?? [];
  const fail = async (status, message) => {
    await removeFiles(files.map(imageUrl));
    return res.status(status).json({ message });
  };

  const post = await prisma.post.findFirst({
    where: { id: Number(req.params.postId), classId: req.cls.id },
  });
  if (!post) return fail(404, "Không tìm thấy bài đăng");
  if (post.authorId !== req.user.id) return fail(403, "Chỉ người đăng mới được sửa bài");

  let keep;
  try {
    keep = JSON.parse(req.body?.keepImages ?? "[]");
  } catch {
    return fail(400, "Dữ liệu ảnh không hợp lệ");
  }
  keep = post.images.filter((u) => Array.isArray(keep) && keep.includes(u)); // chỉ giữ ảnh có thật của bài này
  if (keep.length + files.length > MAX_IMAGES) return fail(400, `Tối đa ${MAX_IMAGES} ảnh`);

  const parsed = contentSchema.safeParse(req.body?.content ?? "");
  if (!parsed.success) return fail(400, parsed.error.issues[0].message);
  if (!parsed.data && !keep.length && !files.length) return fail(400, "Nhập nội dung hoặc chọn ảnh");

  const removed = post.images.filter((u) => !keep.includes(u));
  const updated = await prisma.post.update({
    where: { id: post.id },
    data: { content: parsed.data, images: [...keep, ...files.map(imageUrl)] },
    include,
  });
  await removeFiles(removed);
  res.json(updated);
});

router.delete("/:postId", async (req, res) => {
  const post = await prisma.post.findFirst({
    where: { id: Number(req.params.postId), classId: req.cls.id },
  });
  if (!post) return res.status(404).json({ message: "Không tìm thấy bài đăng" });
  if (post.authorId !== req.user.id && !req.cls.isManager)
    return res.status(403).json({ message: "Bạn không có quyền xóa bài này" });

  await prisma.post.delete({ where: { id: post.id } });
  await removeFiles(post.images);
  res.json({ message: "Đã xóa bài đăng" });
});

/* ---------- Bình luận ---------- */
router.post("/:postId/comments", async (req, res) => {
  const parsed = commentSchema.safeParse(req.body?.content ?? "");
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0].message });

  const post = await prisma.post.findFirst({
    where: { id: Number(req.params.postId), classId: req.cls.id },
    select: { id: true, authorId: true },
  });
  if (!post) return res.status(404).json({ message: "Không tìm thấy bài đăng" });

  const comment = await prisma.comment.create({
    data: { postId: post.id, authorId: req.user.id, content: parsed.data },
    include: { author },
  });

  await notify({
    title: `${comment.author.fullName} đã bình luận trong lớp ${req.cls.code}`,
    content: excerpt(parsed.data),
    type: "COMMENT",
    classId: req.cls.id,
    userIds: [post.authorId, req.cls.teacherId].filter((id) => id !== req.user.id),
  });

  res.status(201).json(comment);
});

async function findComment(req) {
  return prisma.comment.findFirst({
    where: {
      id: Number(req.params.commentId),
      postId: Number(req.params.postId),
      post: { classId: req.cls.id },
    },
  });
}

router.put("/:postId/comments/:commentId", async (req, res) => {
  const parsed = commentSchema.safeParse(req.body?.content ?? "");
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0].message });

  const comment = await findComment(req);
  if (!comment) return res.status(404).json({ message: "Không tìm thấy bình luận" });
  if (comment.authorId !== req.user.id)
    return res.status(403).json({ message: "Chỉ người viết mới được sửa bình luận" });

  res.json(
    await prisma.comment.update({
      where: { id: comment.id }, data: { content: parsed.data }, include: { author },
    })
  );
});

router.delete("/:postId/comments/:commentId", async (req, res) => {
  const comment = await findComment(req);
  if (!comment) return res.status(404).json({ message: "Không tìm thấy bình luận" });
  if (comment.authorId !== req.user.id && !req.cls.isManager)
    return res.status(403).json({ message: "Bạn không có quyền xóa bình luận này" });

  await prisma.comment.delete({ where: { id: comment.id } });
  res.json({ message: "Đã xóa bình luận" });
});

export default router;