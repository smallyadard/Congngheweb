// Ngày hôm nay theo giờ máy chủ, dạng YYYY-MM-DD
export const todayKey = () => new Date().toLocaleDateString("en-CA");

// "2026-12-21" → Date (0h UTC). Sai định dạng hoặc ngày không tồn tại → null
export function parseDateKey(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s ?? "");
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? d : null;
}

export const keyOf = (d) => d.toISOString().slice(0, 10);

// Thứ trong tuần theo quy ước của hệ thống: 2 = Thứ hai ... 8 = Chủ nhật
export const dowOf = (d) => {
  const w = d.getUTCDay();
  return w === 0 ? 8 : w + 1;
};

export const fmtKey = (key) => key.split("-").reverse().join("/");