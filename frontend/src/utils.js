import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
import "dayjs/locale/vi";
import api, { API_ORIGIN } from "./api";

dayjs.extend(relativeTime);

export const errMsg = (e) => e.response?.data?.message || "Có lỗi xảy ra, vui lòng thử lại";

export const dayLabel = (d) => (d === 8 ? "Chủ nhật" : `Thứ ${d}`);

export const slotText = (s) =>
  `${dayLabel(s.dayOfWeek)}, tiết ${s.startPeriod}-${s.endPeriod}${s.room ? `, phòng ${s.room}` : ""}`;

export function findConflicts(classes) {
  const pairs = [];
  for (let i = 0; i < classes.length; i++) {
    for (let j = i + 1; j < classes.length; j++) {
      const clash = classes[i].slots.some((a) =>
        classes[j].slots.some(
          (b) => a.dayOfWeek === b.dayOfWeek && a.startPeriod <= b.endPeriod && b.startPeriod <= a.endPeriod
        )
      );
      if (clash) pairs.push([classes[i].code, classes[j].code]);
    }
  }
  return pairs;
}

// Đường dẫn file do máy chủ lưu (ảnh bài đăng...) → URL đầy đủ
export const fileUrl = (p) => (p?.startsWith("http") ? p : `${API_ORIGIN}${p}`);

// Dưới 7 ngày: "5 phút trước". Lâu hơn: ngày giờ đầy đủ
export function timeText(d) {
  const t = dayjs(d);
  return dayjs().diff(t, "day") < 7 ? t.locale("vi").fromNow() : t.format("DD/MM/YYYY HH:mm");
}

const COLORS = ["#0F766E", "#D99A1E", "#2F6FDE", "#7A55D6", "#D6456A", "#6A9A1F"];
export const classColor = (id) => COLORS[id % COLORS.length];
// Ngày lưu dạng ISO ("2026-12-21T00:00:00.000Z"), chỉ lấy phần ngày để khỏi lệch múi giờ
export const dateKey = (iso) => iso.slice(0, 10);
export const fmtDate = (iso) => dayjs(dateKey(iso)).format("DD/MM/YYYY");
export const dowText = (iso) => {
  const w = dayjs(dateKey(iso)).day();
  return w === 0 ? "Chủ nhật" : `Thứ ${w + 1}`;
};

export const typeMeta = {
  GENERAL: { label: "Thông báo chung", color: "blue" },
  POST: { label: "Bài đăng mới", color: "cyan" },
  COMMENT: { label: "Bình luận", color: "default" },
  CANCEL: { label: "Báo nghỉ", color: "red" },
  MAKEUP: { label: "Báo bù", color: "gold" },
};

export const extOf = (name) => {
  const i = name.lastIndexOf(".");
  return i > 0 ? name.slice(i) : "";
};
export const baseOf = (name) => name.slice(0, name.length - extOf(name).length);

export const formatSize = (b) =>
  b < 1024 ? `${b} B`
  : b < 1048576 ? `${(b / 1024).toFixed(1)} KB`
  : b < 1073741824 ? `${(b / 1048576).toFixed(1)} MB`
  : `${(b / 1073741824).toFixed(2)} GB`;

// Tải file qua API có xác thực. Lỗi trả về dạng blob được đọc lại để errMsg hiển thị đúng
export async function downloadFile(url, filename) {
  try {
    const res = await api.get(url, { responseType: "blob" });
    const href = URL.createObjectURL(res.data);
    const a = document.createElement("a");
    a.href = href;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  } catch (e) {
    if (e.response?.data instanceof Blob) {
      try {
        e.response.data = JSON.parse(await e.response.data.text());
      } catch { /* giữ nguyên */ }
    }
    throw e;
  }
}