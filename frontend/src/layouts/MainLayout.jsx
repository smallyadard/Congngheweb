import { useState } from "react";
import { Layout, Menu, Dropdown, Avatar, Button, Tag } from "antd";
import {
  LogoutOutlined, IdcardOutlined, MenuFoldOutlined,
  MenuUnfoldOutlined, ReadOutlined,
} from "@ant-design/icons";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { menus, roleLabel } from "../config/menus.jsx";
import NotificationBell from "../components/NotificationBell";

const { Sider, Header, Content } = Layout;

const roleColor = { ADMIN: "red", TEACHER: "gold", STUDENT: "cyan" };

export default function MainLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(false);

  const items = menus[user.role];
  const selected = pathname.startsWith("/classes/")
    ? items.find((m) => m.key.endsWith("/classes"))
    : items
        .filter((m) => pathname === m.key || pathname.startsWith(m.key + "/"))
        .sort((a, b) => b.key.length - a.key.length)[0];

  const userMenu = {
    items: [
      { key: "profile", icon: <IdcardOutlined />, label: "Thông tin cá nhân" },
      { type: "divider" },
      { key: "logout", icon: <LogoutOutlined />, label: "Đăng xuất", danger: true },
    ],
    onClick: ({ key }) => {
      if (key === "profile") navigate("/profile");
      if (key === "logout") {
        logout();
        navigate("/login");
      }
    },
  };

  return (
    <Layout hasSider style={{ minHeight: "100vh" }}>
      <Sider
        width={248}
        collapsedWidth={0}
        breakpoint="lg"
        trigger={null}
        collapsed={collapsed}
        onBreakpoint={setCollapsed}
        theme="dark"
        style={{
          position: "sticky",
          top: 0,
          height: "100vh",
          overflow: "auto",
          alignSelf: "flex-start",
        }}
      >
        <div className="h-16 px-5 flex items-center gap-3">
          <div className="w-8 h-8 rounded-md bg-amber-400 flex items-center justify-center text-[#0E3B43] text-lg shrink-0">
            <ReadOutlined />
          </div>
          <span className="text-white font-semibold whitespace-nowrap">Quản lý sinh viên</span>
        </div>
        <Menu
          theme="dark"
          mode="inline"
          items={items}
          selectedKeys={selected ? [selected.key] : []}
          onClick={({ key }) => navigate(key)}
          style={{ padding: "8px 12px", borderInlineEnd: 0 }}
        />
      </Sider>

      <Layout>
        <Header
          className="flex items-center justify-between sticky top-0 z-10"
          style={{ padding: "0 24px", borderBottom: "1px solid #E4E9EB" }}
        >
          <div className="flex items-center gap-3">
            <Button
              type="text"
              icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
              onClick={() => setCollapsed(!collapsed)}
            />
            <span className="font-semibold text-base">
              {selected?.label ?? "Thông tin cá nhân"}
            </span>
          </div>

          <div className="flex items-center gap-3">
            {user.role !== "ADMIN" && (
              <NotificationBell to={`/${user.role.toLowerCase()}/notifications`} />
            )}
            <Dropdown menu={userMenu} trigger={["click"]}>
              <div className="flex items-center gap-3 cursor-pointer">
                <div className="text-right leading-tight hidden sm:block">
                  <div className="font-medium">{user.fullName}</div>
                  <Tag color={roleColor[user.role]} bordered={false} style={{ margin: 0 }}>
                    {roleLabel[user.role]}
                  </Tag>
                </div>
                <Avatar size={36} src={user.avatar} style={{ background: "#0F766E" }}>
                  {user.fullName?.charAt(0)}
                </Avatar>
              </div>
            </Dropdown>
          </div>
        </Header>

        <Content style={{ padding: 24 }}>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
}