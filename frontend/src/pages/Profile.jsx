import { useEffect, useState } from "react";
import { App, Avatar, Button, Card, DatePicker, Form, Input, InputNumber, Spin, Tag } from "antd";
import dayjs from "dayjs";
import api from "../api";
import PageHeader from "../components/PageHeader";
import { roleLabel } from "../config/menus.jsx";
import { useAuth } from "../context/AuthContext";
import { errMsg } from "../utils";

const roleColor = { ADMIN: "red", TEACHER: "gold", STUDENT: "cyan" };

function FieldInput({ f }) {
  const disabled = !f.editable;
  if (f.type === "TEXTAREA") return <Input.TextArea rows={3} maxLength={2000} disabled={disabled} />;
  if (f.type === "NUMBER") return <InputNumber className="!w-full" disabled={disabled} />;
  if (f.type === "DATE")
    return (
      <DatePicker
        format="DD/MM/YYYY" className="w-full" disabled={disabled}
        disabledDate={(d) => d.isAfter(dayjs(), "day")}
      />
    );
  return <Input maxLength={255} disabled={disabled} placeholder={disabled ? "Chưa cập nhật" : undefined} />;
}

const initialOf = (fields) =>
  Object.fromEntries(
    fields.map((f) => [f.key, f.type === "DATE" ? (f.value ? dayjs(f.value) : null) : f.value])
  );

function PasswordCard() {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);

  const onFinish = async ({ currentPassword, newPassword }) => {
    setSaving(true);
    try {
      message.success((await api.put("/profile/password", { currentPassword, newPassword })).data.message);
      form.resetFields();
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title="Đổi mật khẩu">
      <Form form={form} layout="vertical" requiredMark={false} onFinish={onFinish}>
        <Form.Item name="currentPassword" label="Mật khẩu hiện tại" rules={[{ required: true, message: "Nhập mật khẩu hiện tại" }]}>
          <Input.Password autoComplete="current-password" />
        </Form.Item>
        <Form.Item
          name="newPassword" label="Mật khẩu mới"
          rules={[{ required: true, message: "Nhập mật khẩu mới" }, { min: 6, message: "Tối thiểu 6 ký tự" }, { max: 72, message: "Tối đa 72 ký tự" }]}
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>
        <Form.Item
          name="confirm" label="Nhập lại mật khẩu mới" dependencies={["newPassword"]}
          rules={[
            { required: true, message: "Nhập lại mật khẩu mới" },
            ({ getFieldValue }) => ({
              validator: (_, v) =>
                !v || getFieldValue("newPassword") === v
                  ? Promise.resolve()
                  : Promise.reject(new Error("Mật khẩu nhập lại không khớp")),
            }),
          ]}
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>
        <Button type="primary" htmlType="submit" loading={saving}>Đổi mật khẩu</Button>
      </Form>
    </Card>
  );
}

export default function Profile() {
  const { user, refresh } = useAuth();
  const { message } = App.useApp();
  const [profile, setProfile] = useState(null);
  const [version, setVersion] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get("/profile")
      .then((r) => setProfile(r.data))
      .catch((e) => { message.error(errMsg(e)); setProfile({ fields: [] }); });
  }, [message]);

  if (!profile) return <div className="py-20 text-center"><Spin size="large" /></div>;

  const { fields } = profile;
  const hasEditable = fields.some((f) => f.editable);

  const onFinish = async (vals) => {
    const values = {};
    for (const f of fields.filter((x) => x.editable)) {
      const v = vals[f.key];
      values[f.key] = f.type === "DATE" ? (v ? v.format("YYYY-MM-DD") : null) : v ?? null;
    }
    setSaving(true);
    try {
      const res = await api.put("/profile", { values });
      setProfile(res.data);
      setVersion((n) => n + 1);
      await refresh(); // cập nhật tên hiển thị ở góc phải
      message.success("Đã lưu thay đổi");
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader title="Thông tin cá nhân" description="Xem và cập nhật thông tin tài khoản của bạn." />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start">
        <Card>
          <div className="flex items-center gap-4 mb-6 pb-6 border-b border-gray-100">
            <Avatar size={64} src={user.avatar} style={{ background: "#0F766E", fontSize: 26 }}>
              {user.fullName?.charAt(0)}
            </Avatar>
            <div>
              <div className="text-lg font-semibold">{user.fullName}</div>
              <div className="flex items-center gap-2 mt-1">
                <Tag color={roleColor[user.role]} bordered={false} style={{ margin: 0 }}>{roleLabel[user.role]}</Tag>
                <span className="text-gray-500 text-sm">{user.username}</span>
              </div>
            </div>
          </div>

          <Form
            key={version} layout="vertical" requiredMark={false}
            initialValues={initialOf(fields)} onFinish={onFinish}
          >
            <div className="grid sm:grid-cols-2 gap-x-4">
              {fields.map((f) => (
                <Form.Item
                  key={f.key} name={f.key} label={f.label}
                  className={f.type === "TEXTAREA" ? "sm:col-span-2" : ""}
                  rules={[
                    ...(f.editable && f.required ? [{ required: true, message: `Nhập ${f.label.toLowerCase()}` }] : []),
                    ...(f.key === "email" ? [{ type: "email", message: "Email không hợp lệ" }] : []),
                  ]}
                >
                  <FieldInput f={f} />
                </Form.Item>
              ))}
            </div>

            {hasEditable ? (
              <Button type="primary" htmlType="submit" loading={saving}>Lưu thay đổi</Button>
            ) : (
              <div className="text-sm text-gray-500">
                Bạn không có trường nào được phép chỉnh sửa. Hãy liên hệ quản trị viên nếu cần thay đổi thông tin.
              </div>
            )}
          </Form>
        </Card>

        <PasswordCard />
      </div>
    </>
  );
}