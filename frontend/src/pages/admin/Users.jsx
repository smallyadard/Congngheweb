import { useCallback, useEffect, useState } from "react";
import {
  App, Button, Card, DatePicker, Form, Input, Modal,
  Popconfirm, Select, Space, Table, Tag, Tooltip,
} from "antd";
import {
  PlusOutlined, EditOutlined, DeleteOutlined,
  KeyOutlined, LockOutlined, UnlockOutlined,
} from "@ant-design/icons";
import dayjs from "dayjs";
import api from "../../api";
import PageHeader from "../../components/PageHeader";
import { roleLabel } from "../../config/menus.jsx";
import { useAuth } from "../../context/AuthContext";
import { UploadOutlined } from "@ant-design/icons"; // gộp vào dòng import icon có sẵn
import ImportModal from "../../components/ImportModal";

const roleColor = { ADMIN: "red", TEACHER: "gold", STUDENT: "cyan" };
const roleOptions = Object.entries(roleLabel).map(([value, label]) => ({ value, label }));
const errMsg = (e) => e.response?.data?.message || "Có lỗi xảy ra, vui lòng thử lại";

/* ---------- Form thêm / sửa ---------- */
function UserFormModal({ open, record, onClose, onSaved }) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  const [faculties, setFaculties] = useState([]);
  const [systems, setSystems] = useState([]);
  const isEdit = Boolean(record);

  useEffect(() => {
    if (!open) return;
    api.get("/faculties").then((r) => setFaculties(r.data)).catch(() => {});
    api.get("/training-systems").then((r) => setSystems(r.data)).catch(() => {});
  }, [open]);

  const initialValues = record
    ? { ...record, dob: record.dob ? dayjs(record.dob) : null }
    : { role: "STUDENT" };

  const onFinish = async (values) => {
    const body = { ...values, dob: values.dob ? values.dob.format("YYYY-MM-DD") : null };
    setSaving(true);
    try {
      if (isEdit) await api.put(`/users/${record.id}`, body);
      else await api.post("/users", body);
      message.success(isEdit ? "Đã lưu thay đổi" : "Đã thêm người dùng");
      onSaved();
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={isEdit ? "Sửa người dùng" : "Thêm người dùng"}
      open={open}
      onCancel={onClose}
      onOk={() => form.submit()}
      okText={isEdit ? "Lưu thay đổi" : "Thêm người dùng"}
      cancelText="Hủy"
      confirmLoading={saving}
      width={640}
      destroyOnHidden
      afterClose={() => form.resetFields()}
    >
      <Form
        form={form}
        layout="vertical"
        requiredMark={false}
        preserve={false}
        initialValues={initialValues}
        onFinish={onFinish}
        className="mt-4"
      >
        <div className="grid grid-cols-2 gap-x-4">
          <Form.Item name="username" label="Tài khoản"
            rules={[{ required: true, message: "Nhập tài khoản" }, { min: 3, message: "Tối thiểu 3 ký tự" }]}>
            <Input disabled={isEdit} placeholder="Mã sinh viên hoặc mã giáo viên" />
          </Form.Item>

          {isEdit ? (
            <Form.Item name="role" label="Vai trò" rules={[{ required: true }]}>
              <Select options={roleOptions} />
            </Form.Item>
          ) : (
            <Form.Item name="password" label="Mật khẩu"
              rules={[{ required: true, message: "Nhập mật khẩu" }, { min: 6, message: "Tối thiểu 6 ký tự" }]}>
              <Input.Password placeholder="Tối thiểu 6 ký tự" />
            </Form.Item>
          )}

          <Form.Item name="fullName" label="Họ và tên" rules={[{ required: true, message: "Nhập họ tên" }]}>
            <Input />
          </Form.Item>

          {!isEdit && (
            <Form.Item name="role" label="Vai trò" rules={[{ required: true }]}>
              <Select options={roleOptions} />
            </Form.Item>
          )}

          <Form.Item name="email" label="Email" rules={[{ type: "email", message: "Email không hợp lệ" }]}>
            <Input />
          </Form.Item>
          <Form.Item name="phone" label="Số điện thoại">
            <Input />
          </Form.Item>
          <Form.Item name="dob" label="Ngày sinh">
            <DatePicker format="DD/MM/YYYY" className="w-full" disabledDate={(d) => d.isAfter(dayjs())} />
          </Form.Item>
          <Form.Item name="address" label="Địa chỉ">
            <Input />
          </Form.Item>
          <Form.Item name="facultyId" label="Khoa">
            <Select
              allowClear showSearch optionFilterProp="label" placeholder="Chọn khoa"
              options={faculties.map((f) => ({ value: f.id, label: f.name }))}
            />
          </Form.Item>
          <Form.Item name="trainingSystemId" label="Hệ đào tạo">
            <Select
              allowClear placeholder="Chọn hệ đào tạo"
              options={systems.map((s) => ({ value: s.id, label: s.name }))}
            />
          </Form.Item>
        </div>
      </Form>
    </Modal>
  );
}

/* ---------- Trang danh sách ---------- */
export default function Users() {
  const { message } = App.useApp();
  const { user: me } = useAuth();
  const [data, setData] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState({ page: 1, pageSize: 10, search: "", role: "", isActive: "" });
  const [modal, setModal] = useState({ open: false, record: null });
  const [importing, setImporting] = useState(false)
  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/users", { params: query });
      setData(res.data.items);
      setTotal(res.data.total);
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [query, message]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const setFilter = (patch) => setQuery((q) => ({ ...q, ...patch, page: 1 }));

  const run = async (fn, okText) => {
    try {
      const res = await fn();
      message.success(okText ?? res.data.message);
      fetchData();
    } catch (e) {
      message.error(errMsg(e));
    }
  };

  const columns = [
    { title: "Tài khoản", dataIndex: "username", width: 130 },
    { title: "Họ và tên", dataIndex: "fullName" },
    {
      title: "Vai trò", dataIndex: "role", width: 130,
      render: (r) => <Tag color={roleColor[r]} bordered={false}>{roleLabel[r]}</Tag>,
    },
    { title: "Email", dataIndex: "email", render: (v) => v || "—" },
    { title: "Số điện thoại", dataIndex: "phone", width: 140, render: (v) => v || "—" },
    {
      title: "Trạng thái", dataIndex: "isActive", width: 120,
      render: (v) => <Tag color={v ? "green" : "default"} bordered={false}>{v ? "Hoạt động" : "Đã khóa"}</Tag>,
    },
    {
      title: "Thao tác", key: "actions", width: 170, fixed: "right",
      render: (_, r) => {
        const isMe = r.id === me.id;
        return (
          <Space size={4}>
            <Tooltip title="Sửa">
              <Button type="text" icon={<EditOutlined />} onClick={() => setModal({ open: true, record: r })} />
            </Tooltip>
            <Popconfirm
              title="Đặt lại mật khẩu?"
              description='Mật khẩu sẽ về "123456".'
              okText="Đặt lại" cancelText="Hủy"
              onConfirm={() => run(() => api.post(`/users/${r.id}/reset-password`, {}))}
            >
              <Tooltip title="Đặt lại mật khẩu"><Button type="text" icon={<KeyOutlined />} /></Tooltip>
            </Popconfirm>
            <Popconfirm
              title={r.isActive ? "Khóa tài khoản này?" : "Mở khóa tài khoản này?"}
              okText={r.isActive ? "Khóa" : "Mở khóa"} cancelText="Hủy" disabled={isMe}
              onConfirm={() =>
                run(() => api.patch(`/users/${r.id}/status`, { isActive: !r.isActive }),
                  r.isActive ? "Đã khóa tài khoản" : "Đã mở khóa tài khoản")
              }
            >
              <Tooltip title={r.isActive ? "Khóa" : "Mở khóa"}>
                <Button type="text" disabled={isMe} icon={r.isActive ? <LockOutlined /> : <UnlockOutlined />} />
              </Tooltip>
            </Popconfirm>
            <Popconfirm
              title="Xóa người dùng này?"
              description="Không thể hoàn tác."
              okText="Xóa" okButtonProps={{ danger: true }} cancelText="Hủy" disabled={isMe}
              onConfirm={() => run(() => api.delete(`/users/${r.id}`))}
            >
              <Tooltip title="Xóa"><Button type="text" danger disabled={isMe} icon={<DeleteOutlined />} /></Tooltip>
            </Popconfirm>
          </Space>
        );
      },
    },
  ];

  return (
    <>
      <PageHeader
        title="Người dùng"
        description="Quản lý tài khoản của quản trị viên, giáo viên và sinh viên."
        extra={
        <>
            <Button icon={<UploadOutlined />} onClick={() => setImporting(true)}>
            Nhập từ Excel
            </Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setModal({ open: true, record: null })}>
            Thêm người dùng
            </Button>
  </>
}
      />

      <Card>
        <div className="flex flex-wrap gap-3 mb-4">
          <Input.Search
            allowClear
            placeholder="Tìm theo tài khoản, họ tên, email"
            className="max-w-sm"
            onSearch={(v) => setFilter({ search: v })}
          />
          <Select
            allowClear placeholder="Vai trò" options={roleOptions} className="w-40"
            onChange={(v) => setFilter({ role: v ?? "" })}
          />
          <Select
            allowClear placeholder="Trạng thái" className="w-40"
            options={[{ value: "true", label: "Hoạt động" }, { value: "false", label: "Đã khóa" }]}
            onChange={(v) => setFilter({ isActive: v ?? "" })}
          />
        </div>

        <Table
          rowKey="id"
          columns={columns}
          dataSource={data}
          loading={loading}
          scroll={{ x: 900 }}
          locale={{ emptyText: "Không có người dùng phù hợp" }}
          pagination={{
            current: query.page,
            pageSize: query.pageSize,
            total,
            showSizeChanger: true,
            showTotal: (t) => `Tổng ${t} người dùng`,
          }}
          onChange={(p) => setQuery((q) => ({ ...q, page: p.current, pageSize: p.pageSize }))}
        />
      </Card>

      <UserFormModal
        open={modal.open}
        record={modal.record}
        onClose={() => setModal({ open: false, record: null })}
        onSaved={() => { setModal({ open: false, record: null }); fetchData(); }}
      />
      <ImportModal
        open={importing}
        title="người dùng"
        endpoint="/users"
        templateFile="mau-nhap-nguoi-dung.xlsx"
        onClose={() => setImporting(false)}
        onDone={fetchData}
        />
    </>
  );
}