import { Button, Form, Input, App } from "antd";
import { LockOutlined, UserOutlined, ReadOutlined } from "@ant-design/icons";
import { Navigate, useNavigate } from "react-router-dom";
import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { homePath } from "../config/menus.jsx";

// 0 = trống, 1 = tiết học, 2 = tiết nổi bật
const GRID = [
  [1, 0, 1, 0, 0],
  [1, 0, 1, 0, 2],
  [0, 2, 0, 1, 0],
  [0, 1, 0, 1, 0],
  [1, 0, 0, 0, 1],
  [1, 0, 1, 0, 1],
];
const cellClass = ["bg-white/5", "bg-teal-500/60", "bg-amber-400"];

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const [submitting, setSubmitting] = useState(false);

  if (user) return <Navigate to={homePath[user.role]} replace />;

  const onFinish = async ({ username, password }) => {
    setSubmitting(true);
    try {
      const u = await login(username, password);
      message.success(`Xin chào ${u.fullName}`);
      navigate(homePath[u.role], { replace: true });
    } catch (err) {
      message.error(err.response?.data?.message || "Không kết nối được máy chủ");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-[1.1fr_1fr] bg-white">
      {/* Bên trái: lưới thời khóa biểu */}
      <div className="hidden lg:flex flex-col justify-between bg-[#0E3B43] p-14 text-white">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-md bg-amber-400 flex items-center justify-center text-[#0E3B43] text-xl">
            <ReadOutlined />
          </div>
          <span className="font-semibold text-lg">Quản lý sinh viên</span>
        </div>

        <div>
          <div className="grid grid-cols-5 gap-2 max-w-sm mb-10">
            {GRID.flat().map((v, i) => (
              <div key={i} className={`h-11 rounded ${cellClass[v]}`} />
            ))}
          </div>
          <h2 className="text-3xl font-semibold leading-snug max-w-md">
            Lớp học, tài liệu và điểm số của bạn ở cùng một nơi
          </h2>
          <p className="mt-3 text-white/70 max-w-md leading-relaxed">
            Đăng ký học phần, theo dõi lịch học và nhận thông báo từ giáo viên mà không cần chuyển qua lại giữa nhiều công cụ.
          </p>
        </div>

        <p className="text-sm text-white/50">Bài tập lớn môn Công nghệ Web</p>
      </div>

      {/* Bên phải: form */}
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <h1 className="text-2xl font-semibold mb-1">Đăng nhập</h1>
          <p className="text-gray-500 mb-8">Dùng tài khoản do nhà trường cấp.</p>

          <Form layout="vertical" size="large" onFinish={onFinish} autoComplete="off" requiredMark={false}>
            <Form.Item
              name="username"
              label="Tài khoản"
              rules={[{ required: true, message: "Nhập tài khoản" }]}
            >
              <Input prefix={<UserOutlined className="text-gray-400" />} placeholder="Mã sinh viên hoặc mã giáo viên" />
            </Form.Item>
            <Form.Item
              name="password"
              label="Mật khẩu"
              rules={[{ required: true, message: "Nhập mật khẩu" }]}
            >
              <Input.Password prefix={<LockOutlined className="text-gray-400" />} placeholder="Mật khẩu" />
            </Form.Item>
            <Button type="primary" htmlType="submit" block loading={submitting} className="mt-2">
              Đăng nhập
            </Button>
          </Form>

          <p className="text-sm text-gray-400 mt-6">
            Quên mật khẩu? Liên hệ quản trị viên để được cấp lại.
          </p>
        </div>
      </div>
    </div>
  );
}