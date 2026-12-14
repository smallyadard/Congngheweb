import { Router } from "express";
import { z } from "zod";
import archiver from "archiver";
import path from "path";
import { prisma } from "../lib/prisma.js";
import { authenticate } from "../middleware/auth.js";
import { classAccess, managersOnly } from "../middleware/classAccess.js";
import { badRequest } from "../lib/http.js";
import {
  BAD_CHARS, cleanFileName, fixName, removeStored, storedPath, uploadDocs,
} from "../lib/uploadDocs.js";

const router = Router({ mergeParams: true });
router.use(authenticate, classAccess);

const MAX_DEPTH = 5;

const nameSchema = z
  .string().trim().min(1, "Nhập tên").max(100, "Tên tối đa 100 ký tự")
  .refine((n) => !BAD_CHARS.test(n), 'Tên không được chứa các ký tự \\ / : * ? " < > |')
  .refine((n) => n !== "." && n !== ".." && !n.endsWith("."), "Tên không hợp lệ");

const loadFolders = (classId) =>
  prisma.folder.findMany({ where: { classId }, select: { id: true, parentId: true, name: true } });
const mapOf = (folders) => new Map(folders.map((f) => [f.id, f]));

// Đường đi từ thư mục gốc đến thư mục id: [{ id, name }, ...]
function pathOf(map, id) {
  const out = [];
  let cur = map.get(id);
  while (cur) {
    out.unshift({ id: cur.id, name: cur.name });
    cur = cur.parentId ? map.get(cur.parentId) : null;
  }
  return out;
}
const locationOf = (map, id) =>
  id ? pathOf(map, id).map((x) => x.name).join(" / ") : "Thư mục gốc";

function subtreeIds(folders, rootId) {
  const ids = [rootId];
  for (let i = 0; i < ids.length; i++)
    for (const f of folders) if (f.parentId === ids[i]) ids.push(f.id);
  return ids;
}

// Tên (thường hóa) của mọi thư mục và tài liệu đang có trong một thư mục
async function siblingNames(classId, parentId, folders, { folderId, docId } = {}) {
  const docs = await prisma.document.findMany({
    where: { classId, folderId: parentId, ...(docId ? { id: { not: docId } } : {}) },
    select: { name: true },
  });
  const names = folders
    .filter((f) => (f.parentId ?? null) === parentId && f.id !== folderId)
    .map((f) => f.name);
  return new Set([...names, ...docs.map((d) => d.name)].map((n) => n.toLowerCase()));
}

function uniqueName(taken, name) {
  const ext = path.extname(name);
  const base = name.slice(0, name.length - ext.length);
  let candidate = name;
  for (let i = 1; taken.has(candidate.toLowerCase()); i++) candidate = `${base} (${i})${ext}`;
  return candidate;
}

const dto = ({ path: _stored, classId: _class, ...d }) => d;
const byName = (a, b) => a.name.localeCompare(b.name, "vi");

/* ---------- Duyệt và tìm kiếm ---------- */
router.get("/", async (req, res) => {
  const classId = req.cls.id;
  const search = String(req.query.search || "").trim();
  const folderId = req.query.folderId ? Number(req.query.folderId) : null;

  const [folders, totals] = await Promise.all([
    loadFolders(classId),
    prisma.document.aggregate({ where: { classId }, _count: { _all: true }, _sum: { size: true } }),
  ]);
  const map = mapOf(folders);
  const summary = { docCount: totals._count._all, totalSize: totals._sum.size ?? 0 };

  if (search) {
    const q = search.toLowerCase();
    const docs = await prisma.document.findMany({
      where: { classId, name: { contains: search, mode: "insensitive" } },
      orderBy: { name: "asc" }, take: 100,
    });
    return res.json({
      ...summary, breadcrumb: [],
      folders: folders.filter((f) => f.name.toLowerCase().includes(q)).sort(byName).slice(0, 100)
        .map((f) => ({ ...f, location: locationOf(map, f.parentId) })),
      documents: docs.map((d) => ({ ...dto(d), location: locationOf(map, d.folderId) })),
    });
  }

  if (folderId !== null && !map.has(folderId))
    return res.status(404).json({ message: "Không tìm thấy thư mục" });

  const [docs, docCounts] = await Promise.all([
    prisma.document.findMany({ where: { classId, folderId }, orderBy: { name: "asc" } }),
    prisma.document.groupBy({ by: ["folderId"], where: { classId }, _count: { _all: true } }),
  ]);
  const docCountOf = new Map(docCounts.map((g) => [g.folderId, g._count._all]));

  const children = folders
    .filter((f) => (f.parentId ?? null) === folderId)
    .sort(byName)
    .map((f) => ({
      ...f,
      itemCount:
        folders.filter((x) => x.parentId === f.id).length + (docCountOf.get(f.id) ?? 0),
    }));

  res.json({
    ...summary,
    breadcrumb: folderId ? pathOf(map, folderId) : [],
    folders: children,
    documents: docs.map(dto),
  });
});

/* ---------- Thư mục ---------- */
const folderSchema = z.object({
  name: nameSchema,
  parentId: z.number().int().nullable().optional(),
});

router.post("/folders", managersOnly, async (req, res) => {
  const parsed = folderSchema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed);
  const { name } = parsed.data;
  const parentId = parsed.data.parentId ?? null;
  const classId = req.cls.id;

  const folders = await loadFolders(classId);
  const map = mapOf(folders);
  if (parentId !== null) {
    if (!map.has(parentId)) return res.status(404).json({ message: "Không tìm thấy thư mục cha" });
    if (pathOf(map, parentId).length >= MAX_DEPTH)
      return res.status(400).json({ message: `Thư mục chỉ lồng được tối đa ${MAX_DEPTH} cấp` });
  }
  if ((await siblingNames(classId, parentId, folders)).has(name.toLowerCase()))
    return res.status(409).json({ message: "Đã có thư mục hoặc tài liệu cùng tên ở đây" });

  const folder = await prisma.folder.create({
    data: { classId, parentId, name }, select: { id: true, name: true, parentId: true },
  });
  res.status(201).json(folder);
});

router.put("/folders/:id", managersOnly, async (req, res) => {
  const parsed = z.object({ name: nameSchema }).safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed);
  const id = Number(req.params.id);
  const classId = req.cls.id;

  const folders = await loadFolders(classId);
  const folder = folders.find((f) => f.id === id);
  if (!folder) return res.status(404).json({ message: "Không tìm thấy thư mục" });

  const taken = await siblingNames(classId, folder.parentId ?? null, folders, { folderId: id });
  if (taken.has(parsed.data.name.toLowerCase()))
    return res.status(409).json({ message: "Đã có thư mục hoặc tài liệu cùng tên ở đây" });

  res.json(await prisma.folder.update({
    where: { id }, data: { name: parsed.data.name }, select: { id: true, name: true, parentId: true },
  }));
});

router.delete("/folders/:id", managersOnly, async (req, res) => {
  const id = Number(req.params.id);
  const classId = req.cls.id;
  const folders = await loadFolders(classId);
  if (!folders.some((f) => f.id === id))
    return res.status(404).json({ message: "Không tìm thấy thư mục" });

  const ids = subtreeIds(folders, id);
  const docs = await prisma.document.findMany({
    where: { classId, folderId: { in: ids } }, select: { path: true },
  });

  await prisma.folder.delete({ where: { id } }); // thư mục con và tài liệu bị xóa theo (cascade)
  await removeStored(docs.map((d) => d.path));

  res.json({
    message: docs.length ? `Đã xóa thư mục cùng ${docs.length} tài liệu` : "Đã xóa thư mục",
  });
});

/* ---------- Tài liệu ---------- */
router.post("/files", managersOnly, uploadDocs, async (req, res) => {
  const files = req.files ?? [];
  const classId = req.cls.id;
  const discard = async (status, message) => {
    await removeStored(files.map((f) => f.filename));
    return res.status(status).json({ message });
  };

  if (!files.length) return discard(400, "Chưa chọn tệp nào");

  const raw = req.body?.folderId;
  const folderId = raw ? Number(raw) : null;
  const folders = await loadFolders(classId);
  if (raw && !folders.some((f) => f.id === folderId)) return discard(404, "Không tìm thấy thư mục");

  try {
    const taken = await siblingNames(classId, folderId, folders);
    const data = files.map((file) => {
      const name = uniqueName(taken, cleanFileName(fixName(file.originalname)));
      taken.add(name.toLowerCase());
      return { classId, folderId, name, path: file.filename, size: file.size, mimeType: file.mimetype };
    });
    await prisma.document.createMany({ data });
    res.status(201).json({ uploaded: data.length });
  } catch (err) {
    await removeStored(files.map((f) => f.filename));
    throw err;
  }
});

router.put("/files/:id", managersOnly, async (req, res) => {
  const parsed = z.object({ name: nameSchema }).safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed);

  const doc = await prisma.document.findFirst({
    where: { id: Number(req.params.id), classId: req.cls.id },
  });
  if (!doc) return res.status(404).json({ message: "Không tìm thấy tài liệu" });

  const newName = parsed.data.name + path.extname(doc.name); // giữ nguyên phần mở rộng
  const folders = await loadFolders(req.cls.id);
  const taken = await siblingNames(req.cls.id, doc.folderId, folders, { docId: doc.id });
  if (taken.has(newName.toLowerCase()))
    return res.status(409).json({ message: "Đã có thư mục hoặc tài liệu cùng tên ở đây" });

  res.json(dto(await prisma.document.update({ where: { id: doc.id }, data: { name: newName } })));
});

router.delete("/files/:id", managersOnly, async (req, res) => {
  const doc = await prisma.document.findFirst({
    where: { id: Number(req.params.id), classId: req.cls.id },
  });
  if (!doc) return res.status(404).json({ message: "Không tìm thấy tài liệu" });

  await prisma.document.delete({ where: { id: doc.id } });
  await removeStored([doc.path]);
  res.json({ message: "Đã xóa tài liệu" });
});

router.get("/files/:id/download", async (req, res) => {
  const doc = await prisma.document.findFirst({
    where: { id: Number(req.params.id), classId: req.cls.id },
  });
  if (!doc) return res.status(404).json({ message: "Không tìm thấy tài liệu" });

  res.download(storedPath(doc.path), doc.name, (err) => {
    if (err && !res.headersSent)
      res.status(404).json({ message: "Không tìm thấy tệp trên máy chủ" });
  });
});

/* ---------- Tải toàn bộ tài liệu của lớp (giữ cấu trúc thư mục) ---------- */
router.get("/download-all", async (req, res) => {
  const classId = req.cls.id;
  const [folders, docs] = await Promise.all([
    loadFolders(classId),
    prisma.document.findMany({ where: { classId } }),
  ]);
  if (!docs.length) return res.status(400).json({ message: "Lớp chưa có tài liệu nào để tải" });

  const map = mapOf(folders);
  const dirOf = (id) => pathOf(map, id).map((x) => x.name).join("/");

  const archive = archiver("zip", { zlib: { level: 6 } });
  archive.on("warning", (err) => console.error("Cảnh báo khi nén:", err));
  archive.on("error", (err) => {
    console.error(err);
    res.destroy(err);
  });

  res.attachment(`${req.cls.code}-tai-lieu.zip`);
  archive.pipe(res);

  for (const f of folders) archive.append(Buffer.alloc(0), { name: `${dirOf(f.id)}/` });
  for (const d of docs) {
    const dir = d.folderId ? dirOf(d.folderId) : "";
    archive.file(storedPath(d.path), { name: dir ? `${dir}/${d.name}` : d.name });
  }
  await archive.finalize();
});

export default router;