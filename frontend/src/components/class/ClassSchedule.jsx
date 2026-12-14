import { useCallback, useEffect, useMemo, useState } from "react";
import { App, Button, Calendar, Card, Popconfirm, Table, Tag, Tooltip } from "antd";
import { DeleteOutlined, PlusOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import api from "../../api";
import SessionModal from "./SessionModal";
import { useAuth } from "../../context/AuthContext";
import { dateKey, dowText, errMsg, fmtDate, slotText } from "../../utils";

function Legend({ className, children }) {
  return <span className={`text-xs rounded px-2 py-0.5 ${className}`}>{children}</span>;
}

export default function ClassSchedule({ cls }) {
  const { user } = useAuth();
  const { message } = App.useApp();
  const manager = user.role === "ADMIN" || (user.role === "TEACHER" && cls.teacherId === user.id);

  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  const semStart = dateKey(cls.semester.startDate);
  const semEnd = dateKey(cls.semester.endDate);
  const today = dayjs().format("YYYY-MM-DD");

  const fetchData = useCallback(async () => {
    try {
      setSessions((await api.get(`/classes/${cls.id}/sessions`)).data);
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [cls.id, message]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const byDate = useMemo(() => {
    const m = new Map();
    for (const s of sessions) {
      const k = dateKey(s.date);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(s);
    }
    return m;
  }, [sessions]);

  // Sắp tới (gần nhất trước), rồi đến đã qua (mới nhất trước)
  const rows = useMemo(() => {
    const upcoming = sessions.filter((s) => dateKey(s.date) >= today);
    const past = sessions.filter((s) => dateKey(s.date) < today).reverse();
    return [...upcoming, ...past];
  }, [sessions, today]);

  const remove = async (s) => {
    try {
      message.success((await api.delete(`/classes/${cls.id}/sessions/${s.id}`)).data.message);
      fetchData();
    } catch (e) {
      message.error(errMsg(e));
    }
  };

  const cellRender = (date, info) => {
    if (info.type !== "date") return info.originNode;
    const key = date.format("YYYY-MM-DD");
    if (key < semStart || key > semEnd) return null;

    const dow = date.day() === 0 ? 8 : date.day() + 1;
    const items = byDate.get(key) ?? [];
    const cancelled = items.some((s) => s.type === "CANCEL");

    return (
      <div className="space-y-0.5">
        {cls.slots.filter((s) => s.dayOfWeek === dow).map((s) => (
          <div
            key={s.id}
            className={`text-xs rounded px-1 truncate ${
              cancelled ? "bg-red-50 text-red-700 line-through" : "bg-teal-50 text-teal-800"
            }`}
          >
            Tiết {s.startPeriod}-{s.endPeriod}
          </div>
        ))}
        {cancelled && <div className="text-xs font-medium text-red-600">Nghỉ</div>}
        {items.filter((s) => s.type === "MAKEUP").map((s) => (
          <Tooltip key={s.id} title={`Học bù tiết ${s.startPeriod}-${s.endPeriod}${s.room ? `, phòng ${s.room}` : ""}`}>
            <div className="text-xs rounded px-1 truncate bg-amber-50 text-amber-800">
              Bù: tiết {s.startPeriod}-{s.endPeriod}
            </div>
          </Tooltip>
        ))}
      </div>
    );
  };

  const initial = dayjs().isBefore(semStart, "day") ? dayjs(semStart)
    : dayjs().isAfter(semEnd, "day") ? dayjs(semEnd)
    : dayjs();

  const columns = [
    {
      title: "Loại", width: 110,
      render: (_, s) => (
        <Tag color={s.type === "CANCEL" ? "red" : "gold"} bordered={false}>
          {s.type === "CANCEL" ? "Báo nghỉ" : "Báo bù"}
        </Tag>
      ),
    },
    { title: "Ngày", width: 170, render: (_, s) => `${dowText(s.date)}, ${fmtDate(s.date)}` },
    {
      title: "Chi tiết",
      render: (_, s) =>
        s.type === "CANCEL" ? "Nghỉ cả buổi" : `Tiết ${s.startPeriod}-${s.endPeriod}${s.room ? `, phòng ${s.room}` : ""}`,
    },
    { title: "Ghi chú", dataIndex: "note", ellipsis: true, render: (v) => v || "—" },
    ...(manager
      ? [{
          title: "", width: 70,
          render: (_, s) => (
            <Popconfirm
              title={s.type === "CANCEL" ? "Hủy báo nghỉ này?" : "Hủy buổi học bù này?"}
              description={dateKey(s.date) >= today ? "Sinh viên sẽ nhận thông báo hủy." : null}
              okText="Hủy buổi này" cancelText="Giữ lại" okButtonProps={{ danger: true }}
              onConfirm={() => remove(s)}
            >
              <Tooltip title="Xóa"><Button type="text" danger icon={<DeleteOutlined />} /></Tooltip>
            </Popconfirm>
          ),
        }]
      : []),
  ];

  return (
    <div className="space-y-4">
      <Card
        title="Lịch học theo tháng"
        extra={
          manager && (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setModalOpen(true)}>
              Báo nghỉ / báo bù
            </Button>
          )
        }
      >
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 mb-3">
          <div className="text-sm text-gray-500">
            Lịch hằng tuần: {cls.slots.map(slotText).join("; ")}
          </div>
          <div className="flex gap-2">
            <Legend className="bg-teal-50 text-teal-800">Có lớp</Legend>
            <Legend className="bg-red-50 text-red-700">Nghỉ</Legend>
            <Legend className="bg-amber-50 text-amber-800">Học bù</Legend>
          </div>
        </div>
        <div className="overflow-x-auto">
          <div className="min-w-[720px]">
            <Calendar
              defaultValue={initial}
              validRange={[dayjs(semStart), dayjs(semEnd)]}
              cellRender={cellRender}
            />
          </div>
        </div>
      </Card>

      <Card title="Danh sách nghỉ và học bù">
        <Table
          rowKey="id" size="small" columns={columns} dataSource={rows} loading={loading}
          rowClassName={(s) => (dateKey(s.date) < today ? "opacity-60" : "")}
          pagination={{ pageSize: 8, hideOnSinglePage: true }}
          locale={{ emptyText: "Lớp chưa có buổi nghỉ hoặc học bù nào" }}
        />
      </Card>

      <SessionModal
        open={modalOpen} cls={cls}
        onClose={() => setModalOpen(false)}
        onSaved={() => { setModalOpen(false); fetchData(); }}
      />
    </div>
  );
}