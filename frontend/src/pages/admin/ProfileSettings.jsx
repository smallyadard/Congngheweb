import { useCallback, useEffect, useState } from "react";
import { Alert, App, Button, Card, Form, Input, Popconfirm, Select, Switch, Table, Tabs, Tag, Tooltip } from "antd";
import { ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined, EditOutlined, PlusOutlined } from "@ant-design/icons";
import api from "../../api";
import PageHeader from "../../components/PageHeader";
import FormModal from "../../components/FormModal";
import { roleLabel } from "../../config/menus.jsx";
import { errMsg } from "../../utils";

const typeOptions = [
  { value: "TEXT", label: "Văn bản ngắn" },
  { value: "TEXTAREA", label: "Văn bản dài" },
  { value: "NUMBER", label: "Số" },
  { value: "DATE", label: "Ngày" },
];
const typeLabel = Object.fromEntries(typeOptions.map((t) => [t.value, t.label]));

function RoleFields({ role }) {
  const { message } = App.useApp();
  const [fields, setFields] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);
  const [modal, setModal] = useState({ open: false, record: null });

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      setFields((await api.get("/profile-fields", { params: { role } })).data);
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [role, message]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const update = async (f, patch) => {
    setBusy(f.id);
    try {
      const res = await api.put(`/profile-fields/${f.id}`, patch);
      setFields((list) => list.map((x) => (x.id === f.id ? res.data : x)));
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setBusy(null);
    }
  };

  const move = async (f, direction) => {
    setBusy(f.id);
    try {
      await api.post(`/profile-fields/${f.id}/move`, { direction });
      await fetchData();
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setBusy(null);
    }
  };

  const remove = async (f) => {
    try {
      message.success((await api.delete(`/profile-fields/${f.id}`)).data.message);
      fetchData();
    } catch (e) {
      message.error(errMsg(e));
    }
  };

  const columns = [
    {
      title: "Thứ tự", width: 90,
      render: (_, f, i) => (
        <>
          <Button type="text" size="small" icon={<ArrowUpOutlined />} disabled={i === 0 || busy === f.id} onClick={() => move(f, "up")} aria-label="Chuyển lên" />
          <Button type="text" size="small" icon={<ArrowDownOutlined />} disabled={i === fields.length - 1 || busy === f.id} onClick={() => move(f, "down")} aria-label="Chuyển xuống" />
        </>
      ),
    },
    {
      title: "Tên trường",
      render: (_, f) => (
        <div className={f.visible ? "" : "text-gray-400"}>
          <span className="font-medium">{f.label}</span>{" "}
          <Tag bordered={false} style={{ margin: 0 }}>{f.builtin ? "Hệ thống" : typeLabel[f.type]}</Tag>
        </div>
      ),
    },
    {
      title: "Hiển thị", width: 100, align: "center",
      render: (_, f) => (
        <Switch checked={f.visible} disabled={f.locked.visible || busy === f.id} onChange={(v) => update(f, { visible: v })} />
      ),
    },
    {
      title: "Cho phép sửa", width: 130, align: "center",
      render: (_, f) => (
        <Switch
          checked={f.editable && !f.locked.editable}
          disabled={f.locked.editable || !f.visible || busy === f.id}
          onChange={(v) => update(f, { editable: v })}
        />
      ),
    },
    {
      title: "Bắt buộc", width: 100, align: "center",
      render: (_, f) => (
        <Switch
          checked={f.required}
          disabled={f.locked.required || !f.visible || !f.editable || busy === f.id}
          onChange={(v) => update(f, { required: v })}
        />
      ),
    },
    {
      title: "Thao tác", width: 100,
      render: (_, f) => (
        <>
          <Tooltip title="Đổi tên trường">
            <Button type="text" icon={<EditOutlined />} onClick={() => setModal({ open: true, record: f })} />
          </Tooltip>
          {!f.builtin && (
            <Popconfirm
              title="Xóa trường này?" description="Dữ liệu người dùng đã nhập vào trường này sẽ không còn hiển thị."
              okText="Xóa" cancelText="Hủy" okButtonProps={{ danger: true }} onConfirm={() => remove(f)}
            >
              <Tooltip title="Xóa"><Button type="text" danger icon={<DeleteOutlined />} /></Tooltip>
            </Popconfirm>
          )}
        </>
      ),
    },
  ];

  return (
    <Card
      title={`Trường thông tin của ${roleLabel[role].toLowerCase()}`}
      extra={
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setModal({ open: true, record: null })}>
          Thêm trường
        </Button>
      }
    >
      <Table
        rowKey="id" columns={columns} dataSource={fields} loading={loading}
        pagination={false} scroll={{ x: 760 }}
      />

      <FormModal
        open={modal.open} record={modal.record} title="trường thông tin" endpoint="/profile-fields"
        defaults={{ type: "TEXT", visible: true, editable: true, required: false }}
        toForm={(r) => ({ label: r.label })}
        toBody={(v) => ({ ...v, role })}
        onClose={() => setModal({ open: false, record: null })}
        onSaved={() => { setModal({ open: false, record: null }); fetchData(); }}
      >
        <Form.Item name="label" label="Tên trường" rules={[{ required: true, message: "Nhập tên trường" }]}>
          <Input maxLength={60} placeholder="Ví dụ: Số CCCD, Học vị, Lớp sinh hoạt" />
        </Form.Item>
        {!modal.record && (
          <>
            <Form.Item name="type" label="Kiểu dữ liệu" extra="Không thể đổi kiểu sau khi tạo.">
              <Select options={typeOptions} />
            </Form.Item>
            <div className="flex flex-wrap gap-x-8">
              <Form.Item name="visible" label="Hiển thị" valuePropName="checked"><Switch /></Form.Item>
              <Form.Item name="editable" label="Cho phép sửa" valuePropName="checked"><Switch /></Form.Item>
              <Form.Item name="required" label="Bắt buộc" valuePropName="checked"><Switch /></Form.Item>
            </div>
          </>
        )}
      </FormModal>
    </Card>
  );
}

export default function ProfileSettings() {
  return (
    <>
      <PageHeader
        title="Cài đặt thông tin"
        description="Chọn những trường thông tin cá nhân mà từng vai trò nhìn thấy và được chỉnh sửa."
      />
      <Alert
        showIcon type="info" className="mb-4"
        message="Cách hoạt động"
        description={
          <ul className="m-0 pl-5">
            <li>Trường bị tắt hiển thị sẽ biến mất khỏi trang Thông tin cá nhân của vai trò đó.</li>
            <li>Trường không cho phép sửa chỉ hiện để xem. Trường bắt buộc phải có giá trị mới lưu được.</li>
            <li>Tài khoản, họ tên luôn hiển thị; tài khoản, khoa và hệ đào tạo do quản trị viên gán nên người dùng không tự sửa được.</li>
          </ul>
        }
      />
      <Tabs
        items={Object.keys(roleLabel).map((role) => ({
          key: role, label: roleLabel[role], children: <RoleFields role={role} />,
        }))}
      />
    </>
  );
}