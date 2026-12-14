import { prisma } from "./prisma.js";

export const ROLES = ["ADMIN", "TEACHER", "STUDENT"];

// Trường hệ thống. core: không được ẩn. readonly: người dùng không bao giờ tự sửa được. mustRequire: luôn bắt buộc
export const BUILTIN = [
  { key: "username", label: "Tài khoản", type: "TEXT", core: true, readonly: true },
  { key: "fullName", label: "Họ và tên", type: "TEXT", core: true, mustRequire: true },
  { key: "email", label: "Email", type: "TEXT" },
  { key: "phone", label: "Số điện thoại", type: "TEXT" },
  { key: "dob", label: "Ngày sinh", type: "DATE" },
  { key: "address", label: "Địa chỉ", type: "TEXT" },
  { key: "faculty", label: "Khoa", type: "TEXT", readonly: true },
  { key: "trainingSystem", label: "Hệ đào tạo", type: "TEXT", readonly: true },
];
export const builtinOf = (key) => BUILTIN.find((b) => b.key === key);

const HIDDEN_BY_DEFAULT = {
  ADMIN: ["faculty", "trainingSystem"],
  TEACHER: ["trainingSystem"],
  STUDENT: [],
};

let ensured = null;
// Tạo cấu hình mặc định cho các trường hệ thống (chỉ chạy một lần mỗi lần khởi động máy chủ)
export function ensureProfileFields() {
  ensured ??= prisma.profileField
    .createMany({
      data: ROLES.flatMap((role) =>
        BUILTIN.map((b, i) => ({
          role, key: b.key, label: b.label, type: b.type, builtin: true,
          visible: !HIDDEN_BY_DEFAULT[role].includes(b.key),
          editable: !b.readonly,
          required: Boolean(b.mustRequire),
          sortOrder: i,
        }))
      ),
      skipDuplicates: true,
    })
    .catch((err) => {
      ensured = null;
      throw err;
    });
  return ensured;
}

// Công tắc nào bị khóa (không cho quản trị viên đổi)
export function locksOf(field) {
  const b = field.builtin ? builtinOf(field.key) : null;
  return {
    visible: Boolean(b?.core),
    editable: Boolean(b?.readonly),
    required: Boolean(b?.readonly || b?.mustRequire),
  };
}