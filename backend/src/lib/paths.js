import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

const here = path.dirname(fileURLToPath(import.meta.url));

// Công khai (ảnh bài đăng)
export const UPLOAD_DIR = path.resolve(here, "../../uploads");
export const POST_DIR = path.join(UPLOAD_DIR, "posts");

// Tài liệu lớp học: nằm NGOÀI uploads vì uploads được phục vụ công khai
export const DOC_DIR = path.resolve(here, "../../storage/docs");

fs.mkdirSync(POST_DIR, { recursive: true });
fs.mkdirSync(DOC_DIR, { recursive: true });