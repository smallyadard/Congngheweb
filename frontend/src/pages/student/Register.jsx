import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, App, Button, Card, Empty, Input, Popconfirm, Select, Spin, Table, Tabs, Tag } from "antd";
import api from "../../api";
import PageHeader from "../../components/PageHeader";
import Timetable from "../../components/Timetable";
import { errMsg, findConflicts, slotText } from "../../utils";

const blockedText = {
  full: () => "Đã đầy",
  conflict: (b) => `Trùng lớp ${b.with}`,
  same_course: (b) => `Đã có lớp ${b.with}`,
};

export default function Register() {
  const { message } = App.useApp();
  const [semesters, setSemesters] = useState(null); // null: đang tải
  const [semesterId, setSemesterId] = useState();
  const [registered, setRegistered] = useState([]);
  const [avail, setAvail] = useState({ items: [], total: 0 });
  const [query, setQuery] = useState({ page: 1, pageSize: 8, search: "" });
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    api.get("/semesters")
      .then((r) => {
        const open = r.data.filter((s) => s.isOpen);
        setSemesters(open);
        if (open.length) setSemesterId(open[0].id);
      })
      .catch((e) => { message.error(errMsg(e)); setSemesters([]); });
  }, [message]);

  const fetchRegistered = useCallback(async () => {
    if (!semesterId) return;
    try {
      setRegistered((await api.get("/classes/timetable", { params: { semesterId } })).data);
    } catch (e) {
      message.error(errMsg(e));
    }
  }, [semesterId, message]);

  const fetchAvail = useCallback(async () => {
    if (!semesterId) return;
    setLoading(true);
    try {
      setAvail((await api.get("/enrollments/available", { params: { semesterId, ...query } })).data);
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [semesterId, query, message]);

  useEffect(() => { fetchRegistered(); }, [fetchRegistered]);
  useEffect(() => { fetchAvail(); }, [fetchAvail]);

  const act = async (id, fn, okText) => {
    setBusyId(id);
    try {
      await fn();
      message.success(okText);
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setBusyId(null);
      fetchRegistered(); // luôn tải lại vì dữ liệu có thể đã đổi (lớp vừa đầy, học kỳ vừa đóng...)
      fetchAvail();
    }
  };

  const pairs = useMemo(() => findConflicts(registered), [registered]);
  const conflictCodes = useMemo(() => new Set(pairs.flat()), [pairs]);
  const credits = registered.reduce((sum, c) => sum + c.course.credits, 0);

  if (semesters === null)
    return <div className="py-20 text-center"><Spin size="large" /></div>;

  if (!semesters.length)
    return (
      <>
        <PageHeader title="Đăng ký học phần" />
        <Card>
          <Empty description="Hiện chưa có học kỳ nào mở đăng ký. Khi đến đợt đăng ký, quản trị viên sẽ mở học kỳ để bạn chọn lớp." />
        </Card>
      </>
    );

  const slotsCell = (_, r) => r.slots.map((s) => <div key={s.id} className="text-xs">{slotText(s)}</div>);

  const availColumns = [
    {
      title: "Lớp",
      render: (_, r) => (
        <div>
          <div className="font-medium">{r.course.name}</div>
          <div className="text-xs text-gray-400">{r.code}, {r.course.credits} tín chỉ</div>
          <div className="text-xs text-gray-500">{r.teacher.fullName}</div>
        </div>
      ),
    },
    { title: "Lịch học", render: slotsCell },
    { title: "Sĩ số", width: 80, align: "right", render: (_, r) => `${r.enrolled}/${r.capacity}` },
    {
      title: "", width: 130,
      render: (_, r) =>
        r.blocked ? (
          <Tag
            color={r.blocked.reason === "conflict" ? "red" : "default"}
            bordered={false}
            style={{ whiteSpace: "normal" }}
          >
            {blockedText[r.blocked.reason](r.blocked)}
          </Tag>
        ) : (
          <Button
            type="primary" size="small" loading={busyId === r.id}
            onClick={() => act(r.id, () => api.post("/enrollments", { classId: r.id }), `Đã đăng ký lớp ${r.code}`)}
          >
            Đăng ký
          </Button>
        ),
    },
  ];

  const registeredColumns = [
    {
      title: "Lớp",
      render: (_, r) => (
        <div>
          <div className="font-medium">{r.course.name}</div>
          <div className="text-xs text-gray-400">{r.code}, {r.course.credits} tín chỉ</div>
          {conflictCodes.has(r.code) && <Tag color="red" bordered={false}>Trùng giờ</Tag>}
        </div>
      ),
    },
    { title: "Lịch học", render: slotsCell },
    {
      title: "", width: 120,
      render: (_, r) => (
        <Popconfirm
          title="Hủy đăng ký lớp này?" description={`${r.course.name} (${r.code})`}
          okText="Hủy đăng ký" cancelText="Giữ lớp" okButtonProps={{ danger: true }}
          onConfirm={() => act(r.id, () => api.delete(`/enrollments/${r.id}`), `Đã hủy đăng ký lớp ${r.code}`)}
        >
          <Button size="small" danger loading={busyId === r.id}>Hủy đăng ký</Button>
        </Popconfirm>
      ),
    },
  ];

  const semesterName = semesters.find((s) => s.id === semesterId)?.name;

  return (
    <>
      <PageHeader
        title="Đăng ký học phần"
        description={`${semesterName}: đã đăng ký ${registered.length} lớp, ${credits} tín chỉ.`}
        extra={
          semesters.length > 1 && (
            <Select
              value={semesterId} className="w-56"
              options={semesters.map((s) => ({ value: s.id, label: s.name }))}
              onChange={(v) => { setSemesterId(v); setQuery((q) => ({ ...q, page: 1 })); }}
            />
          )
        }
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] items-start">
        <Card>
          <Tabs
            items={[
              {
                key: "available",
                label: "Lớp có thể đăng ký",
                children: (
                  <>
                    <Input.Search
                      allowClear placeholder="Tìm theo tên môn hoặc mã lớp" className="mb-3"
                      onSearch={(v) => setQuery((q) => ({ ...q, search: v, page: 1 }))}
                    />
                    <Table
                      rowKey="id" size="small" columns={availColumns}
                      dataSource={avail.items} loading={loading}
                      locale={{ emptyText: "Không có lớp nào để đăng ký" }}
                      pagination={{
                        current: query.page, pageSize: query.pageSize, total: avail.total,
                        showSizeChanger: false, size: "small",
                      }}
                      onChange={(p) => setQuery((q) => ({ ...q, page: p.current }))}
                    />
                  </>
                ),
              },
              {
                key: "registered",
                label: `Đã đăng ký (${registered.length})`,
                children: (
                  <Table
                    rowKey="id" size="small" columns={registeredColumns}
                    dataSource={registered} pagination={false}
                    locale={{ emptyText: "Bạn chưa đăng ký lớp nào trong học kỳ này" }}
                  />
                ),
              },
            ]}
          />
        </Card>

        <Card title="Thời khóa biểu của bạn">
          {pairs.length > 0 && (
            <Alert
              type="error" showIcon className="mb-4"
              message="Thời khóa biểu có lớp trùng giờ"
              description={pairs.map((p) => `${p[0]} và ${p[1]}`).join("; ")}
            />
          )}
          <Timetable classes={registered} />
        </Card>
      </div>
    </>
  );
}