import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { badRequest, handleDbError } from "../lib/http.js";
import { readSheet, sendTemplate } from "../lib/excel.js";
import { uploadExcel } from "../lib/upload.js";

const router = Router();
router.use(authenticate);

const schema = z.object({
  code: z.string().trim().min(1, "Nhập mã môn"),
  name: z.string().trim().min(1, "Nhập tên môn"),
  credits: z.number("Nhập số tín chỉ").int().min(1, "Tối thiểu 1 tín chỉ").max(15, "Tối đa 15 tín chỉ"),
  description: z.string().trim().optional().nullable(),
});
const msgs = {
  duplicate: "Mã môn đã tồn tại",
  inUse: "Môn học đã có lớp, không thể xóa",
};
const clean = (d) => ({ ...d, description: d.description || null });

router.get("/", async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(100, Number(req.query.pageSize) || 10);
  const search = String(req.query.search || "").trim();
  const where = search
    ? {
        OR: [
          { code: { contains: search, mode: "insensitive" } },
          { name: { contains: search, mode: "insensitive" } },
        ],
      }
    : {};
  const [total, items] = await Promise.all([
    prisma.course.count({ where }),
    prisma.course.findMany({
      where, orderBy: { code: "asc" }, skip: (page - 1) * pageSize, take: pageSize,
    }),
  ]);
  res.json({ items, total });
});

router.post("/", authorize("ADMIN"), async (req, res) => {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed);
  try {
    res.status(201).json(await prisma.course.create({ data: clean(parsed.data) }));
  } catch (err) {
    handleDbError(err, res, msgs);
  }
});

router.put("/:id", authorize("ADMIN"), async (req, res) => {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed);
  try {
    res.json(
      await prisma.course.update({
        where: { id: Number(req.params.id) }, data: clean(parsed.data),
      })
    );
  } catch (err) {
    handleDbError(err, res, msgs);
  }
});

router.delete("/:id", authorize("ADMIN"), async (req, res) => {
  try {
    await prisma.course.delete({ where: { id: Number(req.params.id) } });
    res.json({ message: "Đã xóa môn học" });
  } catch (err) {
    handleDbError(err, res, msgs);
  }
});

router.get("/import-template", authorize("ADMIN"), (req, res) =>
  sendTemplate(res, {
    filename: "mau-nhap-mon-hoc.xlsx",
    headers: ["Mã môn", "Tên môn học", "Số tín chỉ", "Mô tả"],
    widths: [16, 36, 14, 50],
    guide: [
      ["Cột", "Quy định"],
      ["Mã môn", "Bắt buộc, không trùng"],
      ["Tên môn học", "Bắt buộc"],
      ["Số tín chỉ", "Bắt buộc, số nguyên từ 1 đến 15"],
      ["Mô tả", "Không bắt buộc"],
      [],
      ["Ví dụ", "IT3090 | Công nghệ web | 3 | Xây dựng ứng dụng web"],
    ],
  })
);

router.post("/import", authorize("ADMIN"), uploadExcel, async (req, res) => {
  let rows;
  try {
    rows = await readSheet(req.file.buffer, 4);
  } catch {
    return res.status(400).json({ message: "Không đọc được file. Hãy dùng đúng file mẫu (.xlsx)" });
  }
  if (!rows.length) return res.status(400).json({ message: "File không có dòng dữ liệu nào" });
  if (rows.length > 1000) return res.status(400).json({ message: "Mỗi lần nhập tối đa 1000 dòng" });

  const used = new Set(
    (await prisma.course.findMany({ select: { code: true } })).map((c) => c.code.toLowerCase())
  );
  const errors = [];
  const data = [];

  for (const { rowNumber, values } of rows) {
    const [code, name, creditsText, description] = values.map((v) => (v instanceof Date ? "" : v));
    const credits = Number(creditsText);

    const problem =
      !code ? "Thiếu mã môn"
      : used.has(code.toLowerCase()) ? `Mã môn "${code}" đã tồn tại trong hệ thống hoặc bị lặp trong file`
      : !name ? "Thiếu tên môn học"
      : !Number.isInteger(credits) || credits < 1 || credits > 15 ? "Số tín chỉ phải là số nguyên từ 1 đến 15"
      : null;

    if (problem) {
      errors.push({ row: rowNumber, message: problem });
      continue;
    }
    used.add(code.toLowerCase());
    data.push({ code, name, credits, description: description || null });
  }

  try {
    if (data.length) await prisma.course.createMany({ data });
  } catch (err) {
    return handleDbError(err, res, msgs);
  }
  res.json({ imported: data.length, failed: errors.length, errors });
});

export default router;