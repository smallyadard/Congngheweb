import multer from "multer";
import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { DOC_DIR } from "./paths.js";

export const MAX_FILE_SIZE = 20 * 1024 * 1024;
export const MAX_FILES = 10;
export const BAD_CHARS = /[\\/:*?"<>|\u0000-\u001f]/;

const ALLOWED_EXT = new Set([
  ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx",
  ".txt", ".md", ".csv", ".zip", ".rar", ".7z",
  ".png", ".jpg", ".jpeg", ".gif", ".webp",
]);

// busboy đọc tên file theo latin1, đổi lại UTF-8 để giữ dấu tiếng Việt
export function fixName(name) {
  const decoded = Buffer.from(name, "latin1").toString("utf8");
  return decoded.includes("\uFFFD") ? name : decoded;
}

// Làm sạch tên file người dùng gửi lên (ký tự cấm, độ dài), giữ nguyên phần mở rộng
export function cleanFileName(raw) {
  const ext = path.extname(raw).toLowerCase();
  let base = raw
    .slice(0, raw.length - path.extname(raw).length)
    .replace(new RegExp(BAD_CHARS.source, "g"), "_")
    .trim()
    .replace(/\.+$/, "");
  if (!base) base = "tai-lieu";
  return base.slice(0, 100) + ext;
}

const upload = multer({
  storage: multer.diskStorage({
    destination: DOC_DIR,
    filename: (req, file, cb) =>
      cb(null, crypto.randomUUID() + path.extname(fixName(file.originalname)).toLowerCase()),
  }),
  limits: { fileSize: MAX_FILE_SIZE, files: MAX_FILES },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(fixName(file.originalname)).toLowerCase();
    ALLOWED_EXT.has(ext)
      ? cb(null, true)
      : cb(new Error(`Định dạng ${ext || "không xác định"} không được hỗ trợ`));
  },
}).array("files", MAX_FILES);

export const uploadDocs = (req, res, next) =>
  upload(req, res, (err) => {
    if (!err) return next();
    const message =
      err.code === "LIMIT_FILE_SIZE" ? "Mỗi tệp tối đa 20MB"
      : err.code === "LIMIT_FILE_COUNT" || err.code === "LIMIT_UNEXPECTED_FILE" ? `Tối đa ${MAX_FILES} tệp mỗi lần tải lên`
      : err.message;
    res.status(400).json({ message });
  });

export const storedPath = (name) => path.join(DOC_DIR, path.basename(name));
export const removeStored = (names) =>
  Promise.all(names.map((n) => fs.unlink(storedPath(n)).catch(() => {})));