import { useEffect, useState } from "react";
import { App, Button, Card, Empty, Progress, Spin, Tag } from "antd";
import { CheckCircleOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import api from "../../api";
import PageHeader from "../../components/PageHeader";
import { roleLabel } from "../../config/menus.jsx";
import { errMsg, fmtDate, timeText } from "../../utils";

const roleColor = { ADMIN: "red", TEACHER: "gold", STUDENT: "cyan" };

function Tile({ label, value, to }) {
  const navigate = useNavigate();
  return (
    <button
      type="button" onClick={() => navigate(to)}
      className="text-left rounded-lg bg-white border border-gray-200 px-4 py-3 cursor-pointer transition-colors hover:border-teal-600 focus-visible:outline-2 focus-visible:outline-teal-600"
    >
      <div className="text-xs text-gray-500">{label}</div>
      <div className="text-2xl font-semibold mt-0.5">{value}</div>
    </button>
  );
}

export default function Dashboard() {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const [data, setData] = useState(null);

  useEffect(() => {
    api.get("/dashboard")
      .then((r) => setData(r.data))
      .catch((e) => message.error(errMsg(e)));
  }, [message]);

  if (!data) return <div className="py-20 text-center"><Spin size="large" /></div>;

  const { counts, attention, semester, studentsByFaculty, recentUsers } = data;
  const max = Math.max(1, ...studentsByFaculty.map((f) => f.count));

  const todo = [
    semester && !semester.isOpen && { text: `${semester.name} chưa mở đăng ký học phần`, to: "/admin/semesters" },
    attention.studentsWithoutFaculty > 0 && { text: `${attention.studentsWithoutFaculty} sinh viên chưa được gán khoa`, to: "/admin/users" },
    attention.emptyClasses > 0 && { text: `${attention.emptyClasses} lớp chưa có sinh viên`, to: "/admin/classes" },
    attention.lockedUsers > 0 && { text: `${attention.lockedUsers} tài khoản đang bị khóa`, to: "/admin/users" },
  ].filter(Boolean);

  return (
    <>
      <PageHeader title="Tổng quan" description="Số liệu toàn hệ thống." />

      <div className="grid gap-3 grid-cols-2 md:grid-cols-3 xl:grid-cols-6 mb-4">
        <Tile label="Sinh viên" value={counts.students} to="/admin/users" />
        <Tile label="Giáo viên" value={counts.teachers} to="/admin/users" />
        <Tile label="Khoa" value={counts.faculties} to="/admin/faculties" />
        <Tile label="Hệ đào tạo" value={counts.systems} to="/admin/training-systems" />
        <Tile label="Môn học" value={counts.courses} to="/admin/courses" />
        <Tile label="Lớp môn học" value={counts.classes} to="/admin/classes" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2 items-start">
        <div className="space-y-4">
          <Card title="Sinh viên theo khoa">
            {studentsByFaculty.length === 0 ? (
              <Empty description="Chưa có khoa nào" />
            ) : (
              <div className="space-y-2">
                {studentsByFaculty.map((f) => (
                  <div key={f.name} className="flex items-center gap-3 text-sm">
                    <span className="w-40 shrink-0 truncate" title={f.name}>{f.name}</span>
                    <div className="flex-1 h-5 rounded bg-gray-100 overflow-hidden">
                      <div className="h-full rounded bg-teal-700" style={{ width: `${(f.count / max) * 100}%` }} />
                    </div>
                    <span className="w-10 text-right tabular-nums">{f.count}</span>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card title="Lớp đông nhất trong học kỳ">
            {!semester || semester.fullest.length === 0 ? (
              <Empty description="Chưa có lớp nào có sinh viên đăng ký" />
            ) : (
              <div className="space-y-3">
                {semester.fullest.map((c) => (
                  <div key={c.id} role="link" tabIndex={0} className="cursor-pointer"
                    onClick={() => navigate(`/classes/${c.id}`)}
                    onKeyDown={(e) => e.key === "Enter" && navigate(`/classes/${c.id}`)}
                  >
                    <div className="flex justify-between text-sm">
                      <span className="font-medium">{c.code} - {c.courseName}</span>
                      <span className="tabular-nums text-gray-500">{c.enrolled}/{c.capacity}</span>
                    </div>
                    <Progress
                      percent={Math.round((c.enrolled / c.capacity) * 100)} showInfo={false} size="small"
                      status={c.enrolled >= c.capacity ? "exception" : "normal"}
                    />
                    <div className="text-xs text-gray-400">{c.teacherName}</div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card
            title={semester ? (semester.isCurrent ? "Học kỳ hiện tại" : "Học kỳ gần nhất") : "Học kỳ"}
            extra={semester && (
              <Tag color={semester.isOpen ? "green" : "default"} bordered={false} style={{ margin: 0 }}>
                {semester.isOpen ? "Đang mở đăng ký" : "Đã đóng đăng ký"}
              </Tag>
            )}
          >
            {!semester ? (
              <Empty description="Chưa có học kỳ nào">
                <Button type="primary" onClick={() => navigate("/admin/semesters")}>Tạo học kỳ</Button>
              </Empty>
            ) : (
              <>
                <div className="font-semibold text-base">{semester.name}</div>
                <div className="text-sm text-gray-500 mb-4">
                  {fmtDate(semester.startDate)} đến {fmtDate(semester.endDate)}
                </div>
                <div className="grid grid-cols-2 gap-3 mb-4">
                  <div>
                    <div className="text-xs text-gray-500">Số lớp</div>
                    <div className="text-xl font-semibold">{semester.classCount}</div>
                  </div>
                  <div>
                    <div className="text-xs text-gray-500">Lượt đăng ký</div>
                    <div className="text-xl font-semibold">{semester.enrolled}</div>
                  </div>
                </div>
                {semester.fillRate !== null && (
                  <>
                    <div className="flex justify-between text-sm mb-1">
                      <span>Tỷ lệ lấp đầy sĩ số</span>
                      <span className="font-medium">{semester.fillRate}%</span>
                    </div>
                    <Progress percent={semester.fillRate} showInfo={false} />
                  </>
                )}
              </>
            )}
          </Card>

          <Card title="Cần chú ý">
            {todo.length === 0 ? (
              <div className="flex items-center gap-2 text-gray-500">
                <CheckCircleOutlined style={{ color: "#0F766E" }} /> Không có mục nào cần xử lý
              </div>
            ) : (
              <div className="divide-y divide-gray-100">
                {todo.map((t) => (
                  <div key={t.text} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                    <span>{t.text}</span>
                    <Button size="small" onClick={() => navigate(t.to)}>Xem</Button>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card title="Tài khoản mới tạo">
            <div className="divide-y divide-gray-100">
              {recentUsers.map((u) => (
                <div key={u.id} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <div className="font-medium truncate">{u.fullName}</div>
                    <div className="text-xs text-gray-400">{u.username}, {timeText(u.createdAt)}</div>
                  </div>
                  <Tag color={roleColor[u.role]} bordered={false} style={{ margin: 0 }}>{roleLabel[u.role]}</Tag>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}