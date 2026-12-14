import { prisma } from "./prisma.js";

export const MAX_PERIOD = 12;
export const dayName = (d) => (d === 8 ? "Chủ nhật" : `Thứ ${d}`);


export const overlap = (a, b) =>
  a.dayOfWeek === b.dayOfWeek && a.startPeriod <= b.endPeriod && b.startPeriod <= a.endPeriod;

// Kiểm tra các buổi học trong cùng một lớp
export function checkSlots(slots) {
  for (const s of slots)
    if (s.endPeriod < s.startPeriod)
      return "Tiết kết thúc phải lớn hơn hoặc bằng tiết bắt đầu";
  for (let i = 0; i < slots.length; i++)
    for (let j = i + 1; j < slots.length; j++)
      if (overlap(slots[i], slots[j]))
        return `Hai buổi học bị trùng nhau vào ${dayName(slots[i].dayOfWeek)}`;
  return null;
}

// Tìm lớp khác trong cùng học kỳ trùng giáo viên hoặc phòng. Trả về câu báo lỗi hoặc null
export async function findConflict({ semesterId, teacherId, slots, excludeId }) {
  const existing = await prisma.classSlot.findMany({
    where: {
      dayOfWeek: { in: slots.map((s) => s.dayOfWeek) },
      class: { semesterId, id: excludeId ? { not: excludeId } : undefined },
    },
    include: { class: { select: { code: true, teacherId: true } } },
  });

  for (const s of slots) {
    for (const e of existing) {
      if (!overlap(s, e)) continue;
      const when = `${dayName(s.dayOfWeek)}, tiết ${e.startPeriod}-${e.endPeriod}`;
      if (e.class.teacherId === teacherId)
        return `Giáo viên đã dạy lớp ${e.class.code} vào ${when}`;
      if (s.room && e.room && s.room.toLowerCase() === e.room.toLowerCase())
        return `Phòng ${e.room} đã được lớp ${e.class.code} sử dụng vào ${when}`;
    }
  }
  return null;
}

// Đọc lịch dạng text trong Excel: "2:1-3:A101; 4:7-9:B202" (thứ:tiết đầu-tiết cuối:phòng)
export function parseSchedule(text) {
  const parts = String(text).split(/[;\n]/).map((s) => s.trim()).filter(Boolean);
  if (!parts.length) return { error: "Thiếu lịch học" };
  const slots = [];
  for (const p of parts) {
    const m = p.match(/^(\d)\s*:\s*(\d{1,2})\s*-\s*(\d{1,2})(?:\s*:\s*(.+))?$/);
    if (!m)
      return { error: `Lịch "${p}" sai dạng. Đúng dạng thứ:tiết đầu-tiết cuối:phòng, ví dụ 2:1-3:A101` };
    const [dayOfWeek, startPeriod, endPeriod] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (dayOfWeek < 2 || dayOfWeek > 8)
      return { error: `Thứ phải từ 2 đến 8 (8 là Chủ nhật), gặp "${p}"` };
    if (startPeriod < 1 || endPeriod > MAX_PERIOD)
      return { error: `Tiết học phải từ 1 đến ${MAX_PERIOD}, gặp "${p}"` };
    slots.push({ dayOfWeek, startPeriod, endPeriod, room: m[4]?.trim() || null });
  }
  return { slots };
}