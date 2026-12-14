import multer from "multer";
import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { POST_DIR } from "./paths.js";

const EXT = {
  "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif",
};

const upload = multer({
  storage: multer.diskStorage({
    destination: POST_DIR,
    filename: (req, file, cb) => cb(null, crypto.randomUUID() + EXT[file.mimetype]),
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 5 },
  fileFilter: (req, file, cb) =>
    EXT[file.mimetype] ? cb(null, true) : cb(new Error("Chỉ nhận ảnh JPG, PNG, WEBP hoặc GIF")),
}).array("images", 5);

export const uploadImages = (req, res, next) =>
  upload(req, res, (err) => {
    if (!err) return next();
    const message =
      err.code === "LIMIT_FILE_SIZE" ? "Mỗi ảnh tối đa 5MB"
      : err.code === "LIMIT_FILE_COUNT" || err.code === "LIMIT_UNEXPECTED_FILE" ? "Tối đa 5 ảnh"
      : err.message;
    res.status(400).json({ message });
  });

export const imageUrl = (file) => `/uploads/posts/${file.filename}`;

export const removeFiles = (urls) =>
  Promise.all(urls.map((u) => fs.unlink(path.join(POST_DIR, path.basename(u))).catch(() => {})));