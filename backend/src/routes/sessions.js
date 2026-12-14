import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { authenticate } from "../middleware/auth.js";
import { classAccess } from "../middleware/classAccess.js";
import { badRequest } from "../lib/http.js";
import { MAX_PERIOD, dayName } from "../lib/classRules.js";
import { todayKey, parseDateKey, keyOf, dowOf, fmtKey } from "../lib/dates.js";
import { classMemberIds, createNotification } from "../lib/notify.js";

const router = Router({ mergeParams: true });
router.use(authenticate, classAccess);

const managersOnly = (req, res, next) =>
  req.cls.isManager
    ? next()
    : res.status(403).json({ message: "Chỉ giáo viên của lớp mới được báo nghỉ hoặc báo bù" });

const period = z.number().int().min(1, `Tiết học từ 1 đến ${MAX_PERIOD}`).max(MAX_PERIOD, `Tiết học từ 1 đến ${MAX_PERIOD}`);
const schema = z.object({
  type: z.enum(["CANCEL", "MAKEUP"]),
  date: z.string(),
  startPeriod: period.optional().nullable(),
  endPeriod: period.optional().nullable(),
  room: z.string().trim().max(50, "Tên phòng tối đa 50 ký tự").optional().nullable(),
  note: z.string().trim().max(500, "Ghi chú tối đa 500 ký tự").optional().nullable(),
});

// Buổi học bù có trùng giáo viên hoặc phòng với lớp nào khác (cùng học kỳ) vào ngày đó không
async function findMakeupConflict({ cls, date, start, end, room }) {
  const inSemester = { semesterId: cls.semesterId };
  const [slots, makeups] = await Promise.all([
    prisma.classSlot.findMany({
      where: { dayOfWeek: dowOf(date), class: inSemester },
      include: {
        class: {
          select: {
            code: true, teacherId: true,
            sessions: { where: { type: "CANCEL", date }, select: { id: true } },
          },
        },
      },
    }),
    prisma.classSession.findMany({
      where: { type: "MAKEUP", date, class: inSemester },
      include: { class: { select: { code: true, teacherId: true } } },
    }),
  ]);

  const busy = [
    // lịch cố định, bỏ qua lớp đã báo nghỉ đúng ngày đó
    ...slots.filter((s) => !s.class.sessions.length).map((s) => ({
      code: s.class.code, teacherId: s.class.teacherId,
      start: s.startPeriod, end: s.endPeriod, room: s.room,
    })),
    ...makeups.map((m) => ({
      code: m.class.code, teacherId: m.class.teacherId,
      start: m.startPeriod, end: m.endPeriod, room: m.room,
    })),
  ];

  for (const b of busy) {
    if (b.start > end || start > b.end) continue;
    const when = `tiết ${b.start}-${b.end}`;
    if (b.teacherId === cls.teacherId)
      return `Giáo viên đã có buổi học lớp ${b.code} (${when}) vào ngày này`;
    if (room && b.room && b.room.toLowerCase() === room.toLowerCase())
      return `Phòng ${b.room} đã được lớp ${b.code} sử dụng (${when}) vào ngày này`;
  }
  return null;
}

router.get("/", async (req, res) => {
  const items = await prisma.classSession.findMany({
    where: { classId: req.cls.id },
    orderBy: [{ date: "asc" }, { startPeriod: "asc" }],
  });
  res.json(items);
});

router.post("/", managersOnly, async (req, res) => {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return badRequest(res, parsed);
  const d = parsed.data;
  const bad = (status, message) => res.status(status).json({ message });

  const date = parseDateKey(d.date);
  if (!date) return bad(400, "Ngày không hợp lệ");
  if (d.date < todayKey()) return bad(400, "Không thể chọn ngày đã qua");

  const cls = await prisma.class.findUnique({
    where: { id: req.cls.id },
    include: { semester: true, slots: true, course: { select: { name: true } } },
  });
  const semStart = keyOf(cls.semester.startDate);
  const semEnd = keyOf(cls.semester.endDate);
  if (d.date < semStart || d.date > semEnd)
    return bad(400, `Ngày phải nằm trong học kỳ (${fmtKey(semStart)} đến ${fmtKey(semEnd)})`);

  const when = fmtKey(d.date);
  let title, content;

  if (d.type === "CANCEL") {
    const dow = dowOf(date);
    if (!cls.slots.some((s) => s.dayOfWeek === dow))
      return bad(400, `Lớp không có lịch học vào ${dayName(dow)}`);
    const dup = await prisma.classSession.count({
      where: { classId: cls.id, type: "CANCEL", date },
    });
    if (dup) return bad(409, "Ngày này đã được báo nghỉ");

    title = `Lớp ${cls.code} nghỉ học ngày ${when}`;
    content = `${cls.course.name}: nghỉ buổi học ngày ${when}.${d.note ? ` Lý do: ${d.note}` : ""}`;
  } else {
    if (d.startPeriod == null || d.endPeriod == null)
      return bad(400, "Nhập tiết bắt đầu và tiết kết thúc");
    if (d.endPeriod < d.startPeriod)
      return bad(400, "Tiết kết thúc phải lớn hơn hoặc bằng tiết bắt đầu");
    const conflict = await findMakeupConflict({
      cls, date, start: d.startPeriod, end: d.endPeriod, room: d.room,
    });
    if (conflict) return bad(409, conflict);

    title = `Lớp ${cls.code} học bù ngày ${when}`;
    content =
      `${cls.course.name}: học bù ngày ${when}, tiết ${d.startPeriod}-${d.endPeriod}` +
      `${d.room ? `, phòng ${d.room}` : ""}.${d.note ? ` Ghi chú: ${d.note}` : ""}`;
  }

  const userIds = await classMemberIds(cls.id, cls.teacherId, req.user.id);
  const session = await prisma.$transaction(async (tx) => {
    const s = await tx.classSession.create({
      data: {
        classId: cls.id, type: d.type, date,
        startPeriod: d.type === "MAKEUP" ? d.startPeriod : null,
        endPeriod: d.type === "MAKEUP" ? d.endPeriod : null,
        room: d.type === "MAKEUP" ? d.room || null : null,
        note: d.note || null,
      },
    });
    await createNotification(tx, { title, content, type: d.type, classId: cls.id, userIds });
    return s;
  });

  res.status(201).json(session);
});

router.delete("/:sessionId", managersOnly, async (req, res) => {
  const session = await prisma.classSession.findFirst({
    where: { id: Number(req.params.sessionId), classId: req.cls.id },
  });
  if (!session) return res.status(404).json({ message: "Không tìm thấy buổi nghỉ hoặc học bù" });

  await prisma.classSession.delete({ where: { id: session.id } });

  // Buổi đã qua thì không cần báo lại cho ai
  const key = keyOf(session.date);
  if (key >= todayKey()) {
    const cls = await prisma.class.findUnique({
      where: { id: req.cls.id },
      select: { code: true, teacherId: true, course: { select: { name: true } } },
    });
    const when = fmtKey(key);
    const cancel = session.type === "CANCEL";
    await createNotification(prisma, {
      title: cancel
        ? `Hủy báo nghỉ lớp ${cls.code} ngày ${when}`
        : `Hủy buổi học bù lớp ${cls.code} ngày ${when}`,
      content: cancel
        ? `${cls.course.name}: buổi học ngày ${when} vẫn diễn ra theo lịch.`
        : `${cls.course.name}: buổi học bù ngày ${when} không còn diễn ra.`,
      type: session.type,
      classId: req.cls.id,
      userIds: await classMemberIds(req.cls.id, cls.teacherId, req.user.id),
    }).catch((err) => console.error("Không tạo được thông báo:", err));
  }

  res.json({ message: session.type === "CANCEL" ? "Đã hủy báo nghỉ" : "Đã hủy buổi học bù" });
});

export default router;