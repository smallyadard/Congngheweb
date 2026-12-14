import { useCallback, useEffect, useState } from "react";
import {
  App, Button, Card, DatePicker, Drawer, Empty, Form, Input, Pagination,
  Popconfirm, Segmented, Select, Spin, Tag, Tooltip,
} from "antd";
import {
  CheckOutlined, DeleteOutlined, EditOutlined, PlusOutlined, ScheduleOutlined,
} from "@ant-design/icons";
import dayjs from "dayjs";
import { useNavigate } from "react-router-dom";
import api from "../api";
import PageHeader from "../components/PageHeader";
import FormModal from "../components/FormModal";
import ClassSelect from "../components/ClassSelect";
import SessionModal from "../components/class/SessionModal";
import { useAuth } from "../context/AuthContext";
import { errMsg, timeText, typeMeta } from "../utils";

const typeOptions = Object.entries(typeMeta).map(([value, m]) => ({ value, label: m.label }));
const audienceOptions = [
  { value: "ALL", label: "Tất cả giáo viên và sinh viên" },
  { value: "TEACHER", label: "Tất cả giáo viên" },
  { value: "STUDENT", label: "Tất cả sinh viên" },
  { value: "CLASS", label: "Một lớp môn học" },
];
const notifyChanged = () => window.dispatchEvent(new Event("notifications:changed"));

export default function Notifications() {
  const { user } = useAuth();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const isAdmin = user.role === "ADMIN";

  const [query, setQuery] = useState({ page: 1, pageSize: 10, search: "", type: "", range: null, unread: false });
  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState(null);
  const [form, setForm] = useState({ open: false, record: null });
  const [sessionOpen, setSessionOpen] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const { range, ...rest } = query;
      const res = await api.get("/notifications", {
        params: {
          ...rest,
          from: range?.[0]?.format("YYYY-MM-DD"),
          to: range?.[1]?.format("YYYY-MM-DD"),
        },
      });
      setData(res.data);
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [query, message]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const setFilter = (patch) => setQuery((q) => ({ ...q, ...patch, page: 1 }));

  const open = async (n) => {
    setDetail(n);
    if (isAdmin || n.isRead) return;
    try {
      await api.patch(`/notifications/${n.id}/read`);
      setData((d) => ({ ...d, items: d.items.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)) }));
      notifyChanged();
    } catch { /* không quan trọng */ }
  };

  const markAll = async () => {
    try {
      message.success((await api.post("/notifications/read-all")).data.message);
      notifyChanged();
      fetchData();
    } catch (e) {
      message.error(errMsg(e));
    }
  };

  const remove = async (id) => {
    try {
      message.success((await api.delete(`/notifications/${id}`)).data.message);
      fetchData();
    } catch (e) {
      message.error(errMsg(e));
    }
  };

  const goToClass = (n) => {
    const tab = n.type === "CANCEL" || n.type === "MAKEUP" ? "schedule" : "feed";
    navigate(`/classes/${n.class.id}?tab=${tab}`);
  };

  return (
    <>
      <PageHeader
        title="Thông báo"
        description={isAdmin ? "Tất cả thông báo trong hệ thống." : "Thông báo từ nhà trường và các lớp của bạn."}
        extra={
          <>
            {!isAdmin && (
              <Button icon={<CheckOutlined />} onClick={markAll}>Đánh dấu tất cả đã đọc</Button>
            )}
            {user.role !== "STUDENT" && (
              <Button icon={<ScheduleOutlined />} onClick={() => setSessionOpen(true)}>
                Báo nghỉ / báo bù
              </Button>
            )}
            {isAdmin && (
              <Button type="primary" icon={<PlusOutlined />} onClick={() => setForm({ open: true, record: null })}>
                Tạo thông báo
              </Button>
            )}
          </>
        }
      />

      <Card styles={{ body: { padding: 0 } }}>
        <div className="flex flex-wrap items-center gap-3 p-4 border-b border-gray-100">
          <Input.Search
            allowClear placeholder="Tìm theo tiêu đề hoặc nội dung" className="max-w-xs"
            onSearch={(v) => setFilter({ search: v })}
          />
          <Select
            allowClear placeholder="Tất cả loại" className="w-44" options={typeOptions}
            onChange={(v) => setFilter({ type: v ?? "" })}
          />
          <DatePicker.RangePicker
            format="DD/MM/YYYY" placeholder={["Từ ngày", "Đến ngày"]}
            disabledDate={(d) => d.isAfter(dayjs(), "day")}
            onChange={(v) => setFilter({ range: v })}
          />
          {!isAdmin && (
            <Segmented
              options={[{ value: false, label: "Tất cả" }, { value: true, label: "Chưa đọc" }]}
              value={query.unread}
              onChange={(v) => setFilter({ unread: v })}
            />
          )}
        </div>

        <Spin spinning={loading}>
          <div className="min-h-[200px]">
            {!data.items.length && !loading ? (
              <div className="py-16">
                <Empty
                  description={
                    query.search || query.type || query.range || query.unread
                      ? "Không có thông báo phù hợp"
                      : "Chưa có thông báo nào"
                  }
                />
              </div>
            ) : (
              data.items.map((n) => {
                const meta = typeMeta[n.type];
                const unread = !isAdmin && !n.isRead;
                return (
                  <div
                    key={n.id} role="button" tabIndex={0}
                    onClick={() => open(n)}
                    onKeyDown={(e) => e.key === "Enter" && open(n)}
                    className="flex gap-3 px-4 py-3 border-b border-gray-100 last:border-0 cursor-pointer hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-teal-600"
                  >
                    <span
                      className={`mt-2 w-2 h-2 rounded-full shrink-0 ${unread ? "bg-teal-600" : "bg-transparent"}`}
                      aria-label={unread ? "Chưa đọc" : undefined}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Tag color={meta.color} bordered={false} style={{ margin: 0 }}>{meta.label}</Tag>
                        <span className={unread ? "font-semibold" : ""}>{n.title}</span>
                      </div>
                      <div className="text-gray-500 text-sm mt-1 line-clamp-2">{n.content}</div>
                      <div className="text-xs text-gray-400 mt-1">
                        {timeText(n.createdAt)}
                        {n.class && `, lớp ${n.class.code}`}
                        {isAdmin && `, gửi đến ${n.recipientCount} người`}
                      </div>
                    </div>

                    {isAdmin && (
                      <div className="flex shrink-0" onClick={(e) => e.stopPropagation()}>
                        {n.type === "GENERAL" && (
                          <Tooltip title="Sửa">
                            <Button type="text" icon={<EditOutlined />} onClick={() => setForm({ open: true, record: n })} />
                          </Tooltip>
                        )}
                        <Popconfirm
                          title="Xóa thông báo này?" description="Thông báo sẽ biến mất với tất cả người nhận."
                          okText="Xóa" cancelText="Hủy" okButtonProps={{ danger: true }}
                          onConfirm={() => remove(n.id)}
                        >
                          <Tooltip title="Xóa"><Button type="text" danger icon={<DeleteOutlined />} /></Tooltip>
                        </Popconfirm>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </Spin>

        {data.total > query.pageSize && (
          <div className="flex justify-end p-4 border-t border-gray-100">
            <Pagination
              current={query.page} pageSize={query.pageSize} total={data.total} showSizeChanger={false}
              onChange={(page) => setQuery((q) => ({ ...q, page }))}
            />
          </div>
        )}
      </Card>

      <Drawer
        open={Boolean(detail)} onClose={() => setDetail(null)} width={480}
        title={detail?.title}
        footer={
          detail?.class && (
            <Button type="primary" onClick={() => goToClass(detail)}>
              Đến lớp {detail.class.code}
            </Button>
          )
        }
      >
        {detail && (
          <>
            <div className="flex flex-wrap items-center gap-2 mb-4 text-sm text-gray-500">
              <Tag color={typeMeta[detail.type].color} bordered={false} style={{ margin: 0 }}>
                {typeMeta[detail.type].label}
              </Tag>
              <span>{dayjs(detail.createdAt).format("DD/MM/YYYY HH:mm")}</span>
            </div>
            {detail.class && (
              <div className="mb-4 text-sm">
                <span className="text-gray-400">Lớp: </span>
                {detail.class.code} - {detail.class.course.name}
              </div>
            )}
            <div className="whitespace-pre-wrap break-words leading-relaxed">{detail.content}</div>
          </>
        )}
      </Drawer>

      <FormModal
        open={form.open} record={form.record} title="thông báo" endpoint="/notifications" width={600}
        defaults={{ audience: "ALL" }}
        onClose={() => setForm({ open: false, record: null })}
        onSaved={() => { setForm({ open: false, record: null }); fetchData(); }}
      >
        <Form.Item name="title" label="Tiêu đề" rules={[{ required: true, message: "Nhập tiêu đề" }]}>
          <Input maxLength={150} />
        </Form.Item>

        {!form.record && (
          <>
            <Form.Item name="audience" label="Gửi đến" rules={[{ required: true, message: "Chọn người nhận" }]}>
              <Select options={audienceOptions} />
            </Form.Item>
            <Form.Item noStyle shouldUpdate={(p, c) => p.audience !== c.audience}>
              {({ getFieldValue }) =>
                getFieldValue("audience") === "CLASS" && (
                  <Form.Item name="classId" label="Lớp" rules={[{ required: true, message: "Chọn lớp" }]}>
                    <ClassSelect />
                  </Form.Item>
                )
              }
            </Form.Item>
          </>
        )}

        <Form.Item name="content" label="Nội dung" rules={[{ required: true, message: "Nhập nội dung" }]}>
          <Input.TextArea rows={6} maxLength={5000} showCount />
        </Form.Item>
      </FormModal>

      <SessionModal
        open={sessionOpen}
        onClose={() => setSessionOpen(false)}
        onSaved={() => { setSessionOpen(false); fetchData(); }}
      />
    </>
  );
}