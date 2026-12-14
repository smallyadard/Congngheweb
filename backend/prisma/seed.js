// backend/prisma/seed.js
// Tạo dữ liệu demo: khoa, hệ đào tạo, người dùng, môn học, học kỳ, lớp, đăng ký, điểm,
// bài đăng, nghỉ/bù, tài liệu, thông báo, trường thông tin tùy chỉnh.
//
// Chạy:  npm run seed          (hỏi xác nhận)
//        npm run seed -- --yes (bỏ qua hỏi)
//
// CẢNH BÁO: script XÓA TOÀN BỘ dữ liệu hiện có rồi tạo lại từ đầu.

import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import readline from "node:readline/promises";
import { DOC_DIR, POST_DIR } from "../src/lib/paths.js";

const prisma = new PrismaClient();

const PASSWORD = "123456";
const DAY = 86400000;

/* ====================== Tiện ích ====================== */

// Bộ sinh số ngẫu nhiên có hạt giống: chạy lại seed luôn ra cùng một dữ liệu
function makeRng(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = makeRng(20261215);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const pad2 = (n) => String(n).padStart(2, "0");
// Ngày (không giờ) dạng 0h UTC, giống cách hệ thống lưu ngày học kỳ, ngày nghỉ, ngày bù
const dateOnly = (d) => new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
const addDays = (d, n) => new Date(d.getTime() + n * DAY);
const fmtDate = (d) => `${pad2(d.getUTCDate())}/${pad2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
const weekday = (d) => (d.getUTCDay() === 0 ? "Chủ nhật" : `Thứ ${d.getUTCDay() + 1}`);

// Thời điểm cách đây `days` ngày, vào giờ cho trước (giờ máy)
function at(days, hour = 9, minute = 0) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, minute, 0, 0);
  return d;
}

// Ngày đầu tiên từ `from` trở đi rơi vào thứ `dow` (2 = Thứ hai ... 8 = Chủ nhật)
function nextDow(dow, from) {
  const js = dow === 8 ? 0 : dow - 1;
  let d = from;
  while (d.getUTCDay() !== js) d = addDays(d, 1);
  return d;
}

// Tên học kỳ theo lịch năm học: HK1 từ tháng 8 đến tháng 1, HK2 từ tháng 2 đến tháng 7
function semesterName(start) {
  const mid = addDays(start, 60);
  const m = mid.getUTCMonth() + 1;
  const y = mid.getUTCFullYear();
  const ay = m >= 8 ? y : y - 1;
  const term = m >= 8 || m === 1 ? 1 : 2;
  return `HK${term} ${ay}-${ay + 1}`;
}

const excerpt = (s) => {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length > 120 ? one.slice(0, 117) + "..." : one;
};

// Điểm ngẫu nhiên quanh năng lực của sinh viên, làm tròn 0.25, trong khoảng 2 đến 10
const score = (base) =>
  Math.min(10, Math.max(2, Math.round((base + (rand() + rand() + rand() - 1.5) * 1.4) * 4) / 4));

/* ====================== Dữ liệu mẫu ====================== */

const FACULTIES = [
  { code: "CNTT", name: "Công nghệ thông tin", description: "Đào tạo kỹ sư và cử nhân về phần mềm, hệ thống thông tin, mạng và trí tuệ nhân tạo." },
  { code: "DTVT", name: "Điện tử - Viễn thông", description: "Đào tạo về điện tử, vi mạch, truyền thông và hệ thống nhúng." },
  { code: "KT", name: "Kinh tế và Quản lý", description: "Đào tạo về kinh tế, quản trị kinh doanh và quản lý dự án." },
  { code: "NN", name: "Ngoại ngữ", description: "Đào tạo tiếng Anh chuyên ngành và kỹ năng giao tiếp." },
];
const SYSTEMS = ["Chính quy", "Chất lượng cao", "Liên thông"];
const FACULTY_SYSTEMS = {
  CNTT: ["Chính quy", "Chất lượng cao", "Liên thông"],
  DTVT: ["Chính quy", "Chất lượng cao"],
  KT: ["Chính quy", "Liên thông"],
  NN: ["Chính quy"],
};

const TEACHERS = [
  { username: "gv001", fullName: "Nguyễn Văn A", faculty: "CNTT", degree: "Tiến sĩ" },
  { username: "gv002", fullName: "Lê Thị Hương", faculty: "CNTT", degree: "Thạc sĩ" },
  { username: "gv003", fullName: "Phạm Quang Huy", faculty: "CNTT", degree: "Tiến sĩ" },
  { username: "gv004", fullName: "Đặng Thu Hà", faculty: "CNTT", degree: "Thạc sĩ" },
  { username: "gv005", fullName: "Hoàng Minh Tuấn", faculty: "DTVT", degree: "Tiến sĩ" },
  { username: "gv006", fullName: "Vũ Ngọc Anh", faculty: "NN", degree: "Thạc sĩ" },
  { username: "gv007", fullName: "Trần Quốc Bảo", faculty: "KT", degree: "Tiến sĩ" },
];

const COURSES = [
  ["IT3090", "Công nghệ web", 3, "Xây dựng ứng dụng web: HTML, CSS, JavaScript, máy chủ, cơ sở dữ liệu và bảo mật."],
  ["IT3080", "Cơ sở dữ liệu", 3, "Mô hình quan hệ, chuẩn hóa, SQL và thiết kế cơ sở dữ liệu."],
  ["IT3100", "Lập trình hướng đối tượng", 3, "Lớp, đối tượng, kế thừa, đa hình và các nguyên lý thiết kế."],
  ["IT3011", "Cấu trúc dữ liệu và giải thuật", 3, "Danh sách, ngăn xếp, hàng đợi, cây, đồ thị và các giải thuật cơ bản."],
  ["IT3120", "Mạng máy tính", 3, "Mô hình phân tầng, giao thức TCP/IP và các dịch vụ mạng."],
  ["IT3160", "Nhập môn trí tuệ nhân tạo", 3, "Tìm kiếm, biểu diễn tri thức và học máy cơ bản."],
  ["IT3200", "Khai phá dữ liệu", 3, "Tiền xử lý, phân lớp, phân cụm và luật kết hợp."],
  ["IT3210", "An toàn thông tin", 3, "Mật mã, xác thực và các lỗ hổng phổ biến của ứng dụng."],
  ["IT1010", "Nhập môn công nghệ thông tin", 2, "Tổng quan ngành và các kỹ năng làm việc với máy tính."],
  ["IT2010", "Lập trình căn bản", 3, "Biến, cấu trúc điều khiển, hàm và mảng."],
  ["MAT100", "Toán rời rạc", 3, "Logic, tập hợp, quan hệ, tổ hợp và lý thuyết đồ thị."],
  ["MAT101", "Giải tích 1", 3, "Giới hạn, đạo hàm và tích phân của hàm một biến."],
  ["MAT102", "Đại số tuyến tính", 3, "Ma trận, định thức, không gian vector và ánh xạ tuyến tính."],
  ["PHY101", "Vật lý đại cương", 3, "Cơ học, nhiệt học và điện từ học."],
  ["ENG101", "Tiếng Anh cơ bản", 3, "Ngữ pháp và giao tiếp cơ bản."],
  ["ENG201", "Tiếng Anh chuyên ngành", 2, "Đọc hiểu tài liệu kỹ thuật và viết báo cáo bằng tiếng Anh."],
  ["SKL101", "Kỹ năng mềm", 2, "Làm việc nhóm, thuyết trình và quản lý thời gian."],
  ["POL101", "Pháp luật đại cương", 2, "Những vấn đề cơ bản về nhà nước và pháp luật."],
  ["ECO101", "Kinh tế vi mô", 3, "Cung cầu, hành vi người tiêu dùng và thị trường cạnh tranh."],
];

// Mỗi lớp: [thứ, tiết bắt đầu, tiết kết thúc, phòng]. Thứ 2 = Thứ hai ... 8 = Chủ nhật.
// Lịch được sắp để không trùng giáo viên hoặc phòng trong cùng học kỳ.
const CURRENT_CLASSES = [
  { code: "IT3090-01", course: "IT3090", teacher: "gv001", cap: 40, slots: [[2, 1, 3, "A101"]] },
  { code: "IT3090-02", course: "IT3090", teacher: "gv002", cap: 35, slots: [[3, 1, 3, "A102"]] },
  { code: "IT3080-01", course: "IT3080", teacher: "gv003", cap: 40, slots: [[4, 1, 3, "B201"]] },
  { code: "IT3100-01", course: "IT3100", teacher: "gv001", cap: 40, slots: [[4, 7, 9, "A101"]] },
  { code: "IT3011-01", course: "IT3011", teacher: "gv004", cap: 45, slots: [[5, 1, 3, "B202"]] },
  { code: "IT3120-01", course: "IT3120", teacher: "gv002", cap: 30, slots: [[5, 7, 9, "A102"]] },
  { code: "IT3160-01", course: "IT3160", teacher: "gv003", cap: 8, slots: [[2, 4, 6, "B201"]] }, // lớp nhỏ để demo "đã đầy"
  { code: "MAT101-01", course: "MAT101", teacher: "gv005", cap: 60, slots: [[2, 7, 9, "C301"]] },
  { code: "MAT102-01", course: "MAT102", teacher: "gv005", cap: 60, slots: [[3, 7, 9, "C301"]] },
  { code: "PHY101-01", course: "PHY101", teacher: "gv005", cap: 50, slots: [[6, 7, 9, "C302"]] },
  { code: "ENG201-01", course: "ENG201", teacher: "gv006", cap: 40, slots: [[6, 1, 2, "D101"]] },
  { code: "SKL101-01", course: "SKL101", teacher: "gv006", cap: 40, slots: [[2, 2, 4, "D103"]] }, // trùng giờ với IT3090-01 để demo
  { code: "ECO101-01", course: "ECO101", teacher: "gv007", cap: 50, slots: [[3, 4, 6, "E201"]] },
  { code: "ECO101-02", course: "ECO101", teacher: "gv007", cap: 50, slots: [[4, 4, 6, "E201"]] }, // lớp chưa có sinh viên
];
const FULL_CLASS = "IT3160-01";
const EMPTY_CLASS = "ECO101-02";
const SV001_CLASSES = ["IT3090-01", "IT3080-01", "IT3100-01", "MAT101-01"];

const PREVIOUS_CLASSES = [
  { code: "IT1010-01", course: "IT1010", teacher: "gv002", cap: 60, slots: [[2, 1, 3, "A201"]] },
  { code: "IT2010-01", course: "IT2010", teacher: "gv001", cap: 60, slots: [[3, 1, 3, "A201"]] },
  { code: "MAT100-01", course: "MAT100", teacher: "gv005", cap: 60, slots: [[4, 1, 3, "C301"]] },
  { code: "ENG101-01", course: "ENG101", teacher: "gv006", cap: 60, slots: [[5, 1, 3, "D101"]] },
  { code: "POL101-01", course: "POL101", teacher: "gv007", cap: 60, slots: [[6, 1, 3, "E201"]] },
];

const HO = ["Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Huỳnh", "Phan", "Vũ", "Võ", "Đặng", "Bùi", "Đỗ", "Hồ", "Ngô", "Dương", "Lý"];
const DEM_NAM = ["Văn", "Đức", "Minh", "Quang", "Hữu", "Thành", "Gia", "Anh"];
const DEM_NU = ["Thị", "Ngọc", "Thu", "Phương", "Khánh", "Thùy", "Mai", "Bảo"];
const TEN_NAM = ["Hùng", "Dũng", "Nam", "Long", "Khoa", "Tuấn", "Phúc", "Sơn", "Bách", "Hiếu", "Kiên", "Huy", "Đạt", "Việt", "Thắng"];
const TEN_NU = ["Lan", "Hoa", "Linh", "Trang", "Hằng", "Ngân", "Chi", "Vy", "Hà", "Thảo", "Nhung", "Yến", "Quyên", "An", "Châu"];
const ADDRESSES = [
  "Quận Cầu Giấy, Hà Nội", "Quận Hai Bà Trưng, Hà Nội", "Quận Thanh Xuân, Hà Nội", "Huyện Gia Lâm, Hà Nội",
  "Thành phố Bắc Ninh", "Thành phố Hải Dương", "Thành phố Nam Định", "Thành phố Thanh Hóa",
  "Thành phố Vinh, Nghệ An", "Thành phố Thái Nguyên",
];

const STUDENT_COUNT = 30;
const LOCKED_STUDENT = "sv029"; // tài khoản bị khóa, để demo
const NO_FACULTY_STUDENT = "sv030"; // chưa gán khoa, để demo mục "Cần chú ý"

/* ====================== Thông báo ====================== */

async function notify({ title, content, type, classId = null, userIds, createdAt, readRatio = 0.85, unread = [] }) {
  const ids = [...new Set(userIds)];
  if (!ids.length) return;
  const n = await prisma.notification.create({ data: { title, content, type, classId, createdAt } });
  await prisma.notificationRecipient.createMany({
    data: ids.map((userId) => ({
      notificationId: n.id,
      userId,
      isRead: !unread.includes(userId) && rand() < readRatio,
    })),
  });
}

/* ====================== Xác nhận và dọn dữ liệu ====================== */

async function confirm() {
  if (process.env.NODE_ENV === "production") {
    console.error("Không chạy seed trong môi trường production.");
    return false;
  }
  if (process.argv.includes("--yes")) return true;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(
    "Seed sẽ XÓA TOÀN BỘ dữ liệu hiện có trong cơ sở dữ liệu rồi tạo dữ liệu demo.\nGõ yes để tiếp tục: "
  );
  rl.close();
  if (answer.trim().toLowerCase() !== "yes") {
    console.log("Đã hủy, không có gì bị thay đổi.");
    return false;
  }
  return true;
}

async function wipe() {
  const [docs, posts] = await Promise.all([
    prisma.document.findMany({ select: { path: true } }),
    prisma.post.findMany({ select: { images: true } }),
  ]);

  // Xóa theo thứ tự từ bảng phụ thuộc đến bảng gốc
  await prisma.notificationRecipient.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.grade.deleteMany();
  await prisma.gradeComponent.deleteMany();
  await prisma.comment.deleteMany();
  await prisma.post.deleteMany();
  await prisma.document.deleteMany();
  await prisma.folder.deleteMany();
  await prisma.enrollment.deleteMany();
  await prisma.classSession.deleteMany();
  await prisma.classSlot.deleteMany();
  await prisma.class.deleteMany();
  await prisma.semester.deleteMany();
  await prisma.course.deleteMany();
  await prisma.user.deleteMany();
  await prisma.facultyTrainingSystem.deleteMany();
  await prisma.faculty.deleteMany();
  await prisma.trainingSystem.deleteMany();
  await prisma.profileField.deleteMany({ where: { builtin: false } });

  // Xóa các tệp tải lên của dữ liệu cũ
  const gone = (p) => fs.unlink(p).catch(() => {});
  await Promise.all([
    ...docs.map((d) => gone(path.join(DOC_DIR, path.basename(d.path)))),
    ...posts.flatMap((p) => p.images.map((u) => gone(path.join(POST_DIR, path.basename(u))))),
  ]);
}

/* ====================== Chương trình chính ====================== */

async function main() {
  if (!(await confirm())) return;

  console.log("Đang xóa dữ liệu cũ...");
  await wipe();
  const hash = await bcrypt.hash(PASSWORD, 10);

  /* ----- Khoa, hệ đào tạo ----- */
  console.log("Tạo khoa và hệ đào tạo...");
  await prisma.faculty.createMany({ data: FACULTIES });
  await prisma.trainingSystem.createMany({ data: SYSTEMS.map((name) => ({ name })) });
  const facultyId = Object.fromEntries(
    (await prisma.faculty.findMany({ select: { id: true, code: true } })).map((f) => [f.code, f.id])
  );
  const systemId = Object.fromEntries(
    (await prisma.trainingSystem.findMany({ select: { id: true, name: true } })).map((s) => [s.name, s.id])
  );
  await prisma.facultyTrainingSystem.createMany({
    data: Object.entries(FACULTY_SYSTEMS).flatMap(([code, names]) =>
      names.map((n) => ({ facultyId: facultyId[code], trainingSystemId: systemId[n] }))
    ),
  });

  /* ----- Người dùng ----- */
  console.log("Tạo người dùng...");
  const usedNames = new Set(["Trần Thị B"]);
  const newName = () => {
    for (;;) {
      const male = rand() < 0.5;
      const name = `${pick(HO)} ${pick(male ? DEM_NAM : DEM_NU)} ${pick(male ? TEN_NAM : TEN_NU)}`;
      if (!usedNames.has(name)) {
        usedNames.add(name);
        return name;
      }
    }
  };
  const phone = () => `09${String(Math.floor(rand() * 1e8)).padStart(8, "0")}`;
  const birthday = (from, span) =>
    new Date(Date.UTC(from + Math.floor(rand() * span), Math.floor(rand() * 12), 1 + Math.floor(rand() * 28)));

  const facultyPool = [...Array(14).fill("CNTT"), ...Array(6).fill("DTVT"), ...Array(6).fill("KT"), ...Array(4).fill("NN")];
  const students = [];
  for (let i = 1; i <= STUDENT_COUNT; i++) {
    const username = `sv${String(i).padStart(3, "0")}`;
    const faculty = i === 1 ? "CNTT" : username === NO_FACULTY_STUDENT ? null : pick(facultyPool);
    const systems = faculty ? FACULTY_SYSTEMS[faculty] : [];
    students.push({
      username,
      fullName: i === 1 ? "Trần Thị B" : newName(),
      faculty,
      system: faculty ? (i === 1 || rand() < 0.6 ? systems[0] : pick(systems)) : null,
      cohort: `${faculty ?? "CNTT"}-K68-0${1 + Math.floor(rand() * 3)}`,
      ability: i === 1 ? 8.3 : 4.2 + rand() * 4.8,
      active: username !== LOCKED_STUDENT,
    });
  }

  await prisma.user.createMany({
    data: [
      { username: "admin", password: hash, fullName: "Quản trị viên", role: "ADMIN", email: "admin@demo.edu.vn", phone: phone() },
      ...TEACHERS.map((t) => ({
        username: t.username,
        password: hash,
        fullName: t.fullName,
        role: "TEACHER",
        email: `${t.username}@demo.edu.vn`,
        phone: phone(),
        dob: birthday(1972, 16),
        address: pick(ADDRESSES),
        facultyId: facultyId[t.faculty],
        extra: { x_hocvi0001: t.degree },
      })),
      ...students.map((s) => ({
        username: s.username,
        password: hash,
        fullName: s.fullName,
        role: "STUDENT",
        email: `${s.username}@student.demo.edu.vn`,
        phone: phone(),
        dob: birthday(2003, 4),
        address: pick(ADDRESSES),
        isActive: s.active,
        facultyId: s.faculty ? facultyId[s.faculty] : null,
        trainingSystemId: s.system ? systemId[s.system] : null,
        extra: s.faculty ? { x_lopsh0001: s.cohort } : undefined,
      })),
    ],
  });

  const userId = Object.fromEntries(
    (await prisma.user.findMany({ select: { id: true, username: true } })).map((u) => [u.username, u.id])
  );
  const teacher = Object.fromEntries(TEACHERS.map((t) => [t.username, { id: userId[t.username], fullName: t.fullName }]));
  for (const s of students) s.id = userId[s.username];
  const sv001 = students[0];
  const activeStudents = students.filter((s) => s.active);
  const everyone = [...TEACHERS.map((t) => userId[t.username]), ...activeStudents.map((s) => s.id)];

  /* ----- Môn học ----- */
  console.log("Tạo môn học...");
  await prisma.course.createMany({
    data: COURSES.map(([code, name, credits, description]) => ({ code, name, credits, description })),
  });
  const courseRows = await prisma.course.findMany({ select: { id: true, code: true, name: true } });
  const courseId = Object.fromEntries(courseRows.map((c) => [c.code, c.id]));
  const courseName = Object.fromEntries(courseRows.map((c) => [c.code, c.name]));

  /* ----- Học kỳ: một học kỳ đã kết thúc và một học kỳ đang mở đăng ký ----- */
  console.log("Tạo học kỳ...");
  const today = dateOnly(new Date());
  const cur = { start: addDays(today, -40), end: addDays(today, 80) };
  const prev = { start: addDays(cur.start, -190), end: addDays(cur.start, -70) };
  cur.name = semesterName(cur.start);
  prev.name = semesterName(prev.start);
  if (prev.name === cur.name) prev.name += " (trước)";

  const curSem = await prisma.semester.create({
    data: { name: cur.name, startDate: cur.start, endDate: cur.end, isOpen: true },
  });
  const prevSem = await prisma.semester.create({
    data: { name: prev.name, startDate: prev.start, endDate: prev.end, isOpen: false },
  });

  /* ----- Lớp môn học ----- */
  console.log("Tạo lớp môn học...");
  async function createClasses(defs, semesterId) {
    const list = [];
    for (const d of defs) {
      const c = await prisma.class.create({
        data: {
          code: d.code, courseId: courseId[d.course], semesterId,
          teacherId: teacher[d.teacher].id, capacity: d.cap,
        },
      });
      await prisma.classSlot.createMany({
        data: d.slots.map(([dayOfWeek, startPeriod, endPeriod, room]) => ({
          classId: c.id, dayOfWeek, startPeriod, endPeriod, room,
        })),
      });
      list.push({
        id: c.id, code: d.code, course: d.course, courseName: courseName[d.course],
        teacher: teacher[d.teacher], cap: d.cap, members: [],
        slots: d.slots.map(([dow, start, end, room]) => ({ dow, start, end, room })),
      });
    }
    return list;
  }
  const curClasses = await createClasses(CURRENT_CLASSES, curSem.id);
  const prevClasses = await createClasses(PREVIOUS_CLASSES, prevSem.id);
  const byCode = (code) => curClasses.find((c) => c.code === code);

  /* ----- Đăng ký học phần (theo đúng quy tắc của hệ thống) ----- */
  console.log("Đăng ký học phần...");
  const overlap = (a, b) => a.dow === b.dow && a.start <= b.end && b.start <= a.end;
  const clash = (x, y) => x.slots.some((a) => y.slots.some((b) => overlap(a, b)));
  const canJoin = (s, c) =>
    c.members.length < c.cap && !s.classes.some((o) => o.course === c.course || clash(o, c));
  const join = (s, c) => {
    c.members.push(s);
    s.classes.push(c);
  };
  for (const s of students) s.classes = [];

  // sv001 đăng ký sẵn 4 lớp, còn lại để thử đăng ký: lớp trùng giờ, lớp cùng môn, lớp đã đầy
  for (const code of SV001_CLASSES) join(sv001, byCode(code));

  const full = byCode(FULL_CLASS);
  for (const s of activeStudents.filter((x) => x !== sv001)) {
    if (full.members.length >= full.cap) break;
    if (canJoin(s, full)) join(s, full);
  }

  const pool = curClasses.filter((c) => c.code !== FULL_CLASS && c.code !== EMPTY_CLASS);
  for (const s of activeStudents.filter((x) => x !== sv001)) {
    const target = 3 + Math.floor(rand() * 3);
    for (const c of shuffle(pool)) {
      if (s.classes.length >= target) break;
      if (canJoin(s, c)) join(s, c);
    }
  }

  // Học kỳ trước: mọi sinh viên học đủ 5 lớp (lịch các lớp không trùng nhau)
  for (const c of prevClasses) c.members = [...students];

  await prisma.enrollment.createMany({
    data: [
      ...curClasses.flatMap((c) =>
        c.members.map((s) => ({ studentId: s.id, classId: c.id, createdAt: at(35 + Math.floor(rand() * 3), 10) }))
      ),
      ...prevClasses.flatMap((c) =>
        c.members.map((s) => ({ studentId: s.id, classId: c.id, createdAt: at(200, 10) }))
      ),
    ],
  });

  /* ----- Điểm ----- */
  console.log("Nhập điểm...");
  const FULL_WEIGHTS = [["Chuyên cần", 10], ["Giữa kỳ", 30], ["Cuối kỳ", 60]];
  const gradeRows = [];

  async function addGrades(cls, defs, enteredCount) {
    const ids = [];
    for (const [name, weight] of defs) {
      const comp = await prisma.gradeComponent.create({ data: { classId: cls.id, name, weight } });
      ids.push(comp.id);
    }
    for (const s of cls.members)
      for (let i = 0; i < enteredCount; i++)
        gradeRows.push({ componentId: ids[i], studentId: s.id, score: score(s.ability + (i === 0 ? 1 : 0)) });
  }

  for (const c of prevClasses) await addGrades(c, FULL_WEIGHTS, 3); // học kỳ trước: đủ điểm, có tổng kết
  for (const code of ["IT3090-01", "IT3080-01", "IT3100-01"])
    await addGrades(byCode(code), FULL_WEIGHTS, 2); // đang học: chưa có điểm cuối kỳ, hiện "Tạm tính"
  await addGrades(byCode("IT3090-02"), FULL_WEIGHTS.slice(0, 2), 2); // tổng trọng số mới 40%, để thấy cảnh báo
  await prisma.grade.createMany({ data: gradeRows });

  /* ----- Báo nghỉ và học bù (lớp IT3090-01) ----- */
  console.log("Tạo lịch nghỉ và học bù...");
  const c1 = byCode("IT3090-01");
  const pastCancel = nextDow(2, addDays(cur.start, 7));
  const futureCancel = nextDow(2, addDays(today, 8));
  const makeup = nextDow(7, addDays(futureCancel, 1));

  await prisma.classSession.createMany({
    data: [
      { classId: c1.id, type: "CANCEL", date: pastCancel, note: "Giáo viên tham dự hội nghị" },
      { classId: c1.id, type: "CANCEL", date: futureCancel, note: "Giáo viên đi công tác" },
      {
        classId: c1.id, type: "MAKEUP", date: makeup, startPeriod: 1, endPeriod: 3, room: "A101",
        note: `Học bù cho buổi nghỉ ngày ${fmtDate(futureCancel)}`,
      },
    ],
  });

  const c1Members = c1.members.map((s) => s.id);
  await notify({
    title: `Lớp ${c1.code} nghỉ học ngày ${fmtDate(pastCancel)}`,
    content: `${c1.courseName}: nghỉ buổi học ngày ${fmtDate(pastCancel)}. Lý do: Giáo viên tham dự hội nghị`,
    type: "CANCEL", classId: c1.id, userIds: c1Members,
    createdAt: new Date(addDays(pastCancel, -3).getTime() + 9 * 3600000), readRatio: 0.95,
  });
  await notify({
    title: `Lớp ${c1.code} nghỉ học ngày ${fmtDate(futureCancel)}`,
    content: `${c1.courseName}: nghỉ buổi học ngày ${fmtDate(futureCancel)}. Lý do: Giáo viên đi công tác`,
    type: "CANCEL", classId: c1.id, userIds: c1Members, createdAt: at(2, 9), readRatio: 0.4, unread: [sv001.id],
  });
  await notify({
    title: `Lớp ${c1.code} học bù ngày ${fmtDate(makeup)}`,
    content: `${c1.courseName}: học bù ngày ${fmtDate(makeup)}, tiết 1-3, phòng A101. Ghi chú: Học bù cho buổi nghỉ ngày ${fmtDate(futureCancel)}`,
    type: "MAKEUP", classId: c1.id, userIds: c1Members, createdAt: at(2, 10), readRatio: 0.4, unread: [sv001.id],
  });

  /* ----- Tài liệu lớp học ----- */
  console.log("Tạo tài liệu...");
  const MIME = { ".md": "text/markdown", ".txt": "text/plain", ".csv": "text/csv" };
  const addFolder = async (cls, name, parentId = null) =>
    (await prisma.folder.create({ data: { classId: cls.id, parentId, name } })).id;
  async function addDoc(cls, folderId, name, content) {
    const ext = path.extname(name).toLowerCase();
    const stored = crypto.randomUUID() + ext;
    const buf = Buffer.from(content, "utf8");
    await fs.writeFile(path.join(DOC_DIR, stored), buf);
    await prisma.document.create({
      data: { classId: cls.id, folderId, name, path: stored, size: buf.length, mimeType: MIME[ext] ?? null },
    });
  }

  const lectures = await addFolder(c1, "Bài giảng");
  const exercises = await addFolder(c1, "Bài tập");
  await addDoc(c1, null, "Đề cương môn học.md",
    "# Công nghệ web\n\n## Mục tiêu\n- Hiểu cách trình duyệt và máy chủ giao tiếp qua HTTP.\n- Xây dựng được ứng dụng web có đăng nhập, phân quyền và cơ sở dữ liệu.\n\n## Đánh giá\n- Chuyên cần: 10%\n- Giữa kỳ: 30%\n- Cuối kỳ: 60%\n");
  await addDoc(c1, lectures, "Tuần 1 - HTML và CSS.md",
    "# Tuần 1: HTML và CSS\n\n1. Cấu trúc một trang HTML.\n2. Bố cục bằng flexbox và grid.\n3. Thiết kế đáp ứng (responsive).\n");
  await addDoc(c1, lectures, "Tuần 2 - JavaScript cơ bản.md",
    "# Tuần 2: JavaScript cơ bản\n\n1. Biến, hàm, mảng, đối tượng.\n2. Thao tác DOM và xử lý sự kiện.\n3. Gọi API bằng fetch.\n");
  await addDoc(c1, exercises, "Bài tập tuần 1.txt",
    "Bài tập tuần 1\n\n1. Dựng trang giới thiệu bản thân gồm tiêu đề, ảnh, danh sách sở thích.\n2. Làm trang hiển thị đẹp trên cả điện thoại và máy tính.\nHạn nộp: trước buổi học tuần sau.\n");
  await addDoc(c1, exercises, "Dữ liệu mẫu.csv",
    "\uFEFFmã,họ tên,điểm\nSV001,Trần Thị B,8.5\nSV002,Lê Văn C,7.0\nSV003,Phạm Thị D,9.0\n");

  const c3 = byCode("IT3080-01");
  await addDoc(c3, null, "Đề cương môn học.md",
    "# Cơ sở dữ liệu\n\n## Nội dung\n- Mô hình thực thể liên kết (ERD)\n- Chuẩn hóa đến dạng chuẩn 3\n- Ngôn ngữ SQL\n");
  const erd = await addFolder(c3, "Bài tập ERD");
  await addDoc(c3, erd, "Bài tập số 2.txt",
    "Bài tập số 2: vẽ ERD cho hệ thống quản lý thư viện gồm sách, độc giả và phiếu mượn.\n");

  /* ----- Bài đăng và bình luận ----- */
  console.log("Tạo bài đăng...");
  const svgName = `${crypto.randomUUID()}.svg`;
  const cells = [0, 1, 2, 3, 4]
    .flatMap((col) => [0, 1, 2].map((row) => ({ col, row })))
    .filter(({ col, row }) => (col * 3 + row) % 4 !== 3)
    .map(({ col, row }) => {
      const fill = (col + row) % 3 === 0 ? "#D99A1E" : "#14877D";
      return `<rect x="${620 + col * 105}" y="${130 + row * 105}" width="95" height="95" rx="10" fill="${fill}" opacity="0.9"/>`;
    })
    .join("");
  await fs.writeFile(
    path.join(POST_DIR, svgName),
    `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="600" viewBox="0 0 1200 600">` +
      `<rect width="1200" height="600" fill="#0E3B43"/>${cells}` +
      `<text x="70" y="290" font-family="Arial, sans-serif" font-size="68" font-weight="700" fill="#FFFFFF">Công nghệ web</text>` +
      `<text x="70" y="355" font-family="Arial, sans-serif" font-size="34" fill="#9BD3CC">Lớp ${c1.code}, ${cur.name}</text></svg>`
  );

  async function addPost(cls, author, text, daysAgo, { images = [], comments = [], readRatio = 0.85, unread = [] } = {}) {
    const createdAt = at(daysAgo, 8 + Math.floor(rand() * 9), Math.floor(rand() * 60));
    const post = await prisma.post.create({
      data: { classId: cls.id, authorId: author.id, content: text, images, createdAt },
    });
    const rows = comments.map(([by, body], i) => ({
      postId: post.id, authorId: by.id, content: body,
      createdAt: new Date(createdAt.getTime() + (i + 1) * 47 * 60000),
    }));
    if (rows.length) await prisma.comment.createMany({ data: rows });

    await notify({
      title: `Bài đăng mới trong lớp ${cls.code}`,
      content: `${cls.courseName}: ${excerpt(text)}`,
      type: "POST", classId: cls.id,
      userIds: cls.members.map((s) => s.id).filter((id) => id !== author.id),
      createdAt, readRatio, unread,
    });
    for (const [i, row] of rows.entries()) {
      if (row.authorId === author.id) continue;
      await notify({
        title: `${comments[i][0].fullName} đã bình luận trong lớp ${cls.code}`,
        content: excerpt(row.content),
        type: "COMMENT", classId: cls.id, userIds: [author.id], createdAt: row.createdAt, readRatio: 0.5,
      });
    }
  }

  const gv1 = teacher.gv001;
  const m = c1.members; // sinh viên của lớp IT3090-01
  await addPost(c1, gv1,
    "Chào mừng các bạn đến với lớp Công nghệ web (IT3090-01).\n\nTrong học kỳ này chúng ta sẽ đi từ HTML, CSS đến xây dựng một ứng dụng web đầy đủ gồm giao diện, máy chủ và cơ sở dữ liệu. Các bạn xem đề cương trong mục Tài liệu và đặt câu hỏi ngay dưới bài này nếu có thắc mắc.",
    38, {
      images: [`/uploads/posts/${svgName}`], readRatio: 0.95,
      comments: [
        [m[0], "Em chào thầy ạ, em đã xem đề cương rồi ạ."],
        [m[1], "Thầy cho em hỏi lớp mình có làm bài tập lớn theo nhóm không ạ?"],
        [gv1, "Có nhé em, thầy sẽ thông báo chi tiết trong tuần sau."],
      ],
    });
  await addPost(c1, gv1,
    "Hướng dẫn chuẩn bị môi trường: cài Node.js bản LTS, Visual Studio Code và Git. Các bạn tạo tài khoản GitHub để nộp bài. Bạn nào gặp lỗi khi cài đặt thì bình luận bên dưới, cả lớp cùng hỗ trợ.",
    30, {
      readRatio: 0.95,
      comments: [
        [m[2], "Em cài Node.js xong nhưng lệnh npm chưa nhận ạ, em phải làm sao?"],
        [m[3], "Bạn thử mở lại cửa sổ terminal sau khi cài là được đó."],
      ],
    });
  await addPost(c1, gv1,
    "Bài tập lớn: xây dựng website quản lý theo nhóm 3 sinh viên. Mỗi nhóm đăng ký đề tài trong tuần này bằng cách bình luận dưới bài đăng (ghi tên thành viên và tên đề tài).\n\nYêu cầu tối thiểu: đăng nhập có phân quyền, ít nhất 3 chức năng thêm, sửa, xóa và giao diện hiển thị tốt trên điện thoại.",
    12, {
      readRatio: 0.9,
      comments: [
        [m[4], "Nhóm em xin đăng ký đề tài Quản lý thư viện ạ."],
        [m[5], "Nhóm em xin đăng ký đề tài Quản lý sinh viên ạ."],
      ],
    });
  await addPost(c1, gv1,
    "Điểm chuyên cần và điểm giữa kỳ đã được cập nhật. Các bạn xem trong tab Điểm của lớp. Nếu thấy sai sót, nhắn thầy trong tuần này để kịp điều chỉnh.",
    5, { readRatio: 0.5, unread: [sv001.id], comments: [[m[6], "Em cảm ơn thầy ạ."]] });
  await addPost(c1, gv1,
    `Nhắc các bạn: lớp nghỉ ${weekday(futureCancel)} ngày ${fmtDate(futureCancel)} và học bù vào ${weekday(makeup)} ngày ${fmtDate(makeup)}, tiết 1-3, phòng A101. Chi tiết xem tab Lịch học.`,
    1, { readRatio: 0.3, unread: [sv001.id] });

  await addPost(byCode("IT3090-02"), teacher.gv002,
    "Lớp IT3090-02 bắt đầu bài thực hành đầu tiên. Các bạn nộp mã nguồn qua GitHub và gửi đường dẫn vào bình luận dưới bài này.",
    15, { comments: [[byCode("IT3090-02").members[0], "Em đã nộp bài ạ, link em để trong bình luận."]] });
  await addPost(c3, teacher.gv003,
    "Tuần này chúng ta học chuẩn hóa cơ sở dữ liệu. Các bạn ôn lại khái niệm khóa chính, khóa ngoại trước giờ học.", 20);
  await addPost(c3, teacher.gv003,
    "Bài tập số 2 về mô hình ERD đã có trong mục Tài liệu, hạn nộp là buổi học tuần sau.",
    6, { readRatio: 0.5, unread: [sv001.id], comments: [[c3.members[1] ?? c3.members[0], "Thầy ơi bài này nộp trực tiếp trên lớp hay qua email ạ?"]] });
  const c4 = byCode("IT3100-01");
  await addPost(c4, gv1, "Buổi tới ta ôn tập kế thừa và đa hình. Các bạn làm trước phần bài tập trong tài liệu.", 18);
  await addPost(c4, gv1, "Đã cập nhật điểm chuyên cần và giữa kỳ lên hệ thống.", 3, { readRatio: 0.4, unread: [sv001.id] });
  await addPost(byCode("IT3011-01"), teacher.gv004,
    "Kiểm tra 15 phút đầu giờ buổi sau về danh sách liên kết và ngăn xếp. Các bạn chuẩn bị giấy nháp.", 10);

  /* ----- Thông báo chung ----- */
  console.log("Tạo thông báo chung...");
  await notify({
    title: `Khai giảng ${cur.name}`,
    content: `Học kỳ ${cur.name} bắt đầu từ ngày ${fmtDate(cur.start)}. Sinh viên kiểm tra thời khóa biểu ở mục Thời khóa biểu, giáo viên kiểm tra lớp được phân công ở mục Lớp giảng dạy.`,
    type: "GENERAL", userIds: everyone, createdAt: at(42, 8), readRatio: 0.95,
  });
  await notify({
    title: `Đăng ký học phần ${cur.name}`,
    content: "Hệ thống đang mở đăng ký học phần. Sinh viên vào mục Đăng ký học phần để chọn lớp; lớp trùng giờ hoặc đã đủ sĩ số sẽ không đăng ký được.",
    type: "GENERAL", userIds: activeStudents.map((s) => s.id), createdAt: at(45, 8), readRatio: 0.9,
  });
  await notify({
    title: "Đổi mật khẩu sau lần đăng nhập đầu tiên",
    content: `Tài khoản mới được cấp có mật khẩu mặc định là ${PASSWORD}. Hãy đổi mật khẩu tại Thông tin cá nhân để bảo vệ tài khoản của bạn.`,
    type: "GENERAL", userIds: everyone, createdAt: at(2, 14), readRatio: 0.3, unread: [sv001.id, teacher.gv001.id],
  });

  /* ----- Trường thông tin cá nhân tùy chỉnh ----- */
  await prisma.profileField.createMany({
    data: [
      { role: "TEACHER", key: "x_hocvi0001", label: "Học vị", type: "TEXT", builtin: false, visible: true, editable: true, required: false, sortOrder: 8 },
      { role: "STUDENT", key: "x_lopsh0001", label: "Lớp sinh hoạt", type: "TEXT", builtin: false, visible: true, editable: false, required: false, sortOrder: 8 },
    ],
  });

  /* ----- Tổng kết ----- */
  const total = (rows) => rows.reduce((n, c) => n + c.members.length, 0);
  console.log(`
Xong. Dữ liệu demo đã sẵn sàng.

  ${FACULTIES.length} khoa, ${SYSTEMS.length} hệ đào tạo, ${COURSES.length} môn học, 2 học kỳ
  1 quản trị viên, ${TEACHERS.length} giáo viên, ${STUDENT_COUNT} sinh viên
  ${curClasses.length + prevClasses.length} lớp (${total(curClasses)} lượt đăng ký học kỳ hiện tại, ${total(prevClasses)} lượt học kỳ trước)
  Học kỳ đang mở đăng ký: ${cur.name}

Tài khoản (mật khẩu chung ${PASSWORD}):
  admin                       quản trị viên
  gv001 ... gv007             giáo viên (gv001 dạy IT3090-01 có đủ bài đăng, lịch nghỉ/bù, tài liệu)
  sv001 ... sv030             sinh viên (sv001 có sẵn 4 lớp, còn lớp trùng giờ, cùng môn và lớp đã đầy để thử đăng ký)
  ${LOCKED_STUDENT}                       tài khoản đã bị khóa
  ${NO_FACULTY_STUDENT}                       sinh viên chưa gán khoa
`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());