import {
  DashboardOutlined, UserOutlined, BankOutlined, ApartmentOutlined,
  BookOutlined, CalendarOutlined, TeamOutlined, BellOutlined,
  FormOutlined, ScheduleOutlined, TrophyOutlined, SettingOutlined,
} from "@ant-design/icons";

export const menus = {
  ADMIN: [
    { key: "/admin", label: "Tổng quan", icon: <DashboardOutlined /> },
    { key: "/admin/users", label: "Người dùng", icon: <UserOutlined /> },
    { key: "/admin/faculties", label: "Khoa", icon: <BankOutlined /> },
    { key: "/admin/training-systems", label: "Hệ đào tạo", icon: <ApartmentOutlined /> },
    { key: "/admin/courses", label: "Môn học", icon: <BookOutlined /> },
    { key: "/admin/semesters", label: "Học kỳ", icon: <CalendarOutlined /> },
    { key: "/admin/classes", label: "Lớp môn học", icon: <TeamOutlined /> },
    { key: "/admin/notifications", label: "Thông báo", icon: <BellOutlined /> },
    { key: "/admin/profile-settings", label: "Cài đặt thông tin", icon: <SettingOutlined /> },
  ],
  TEACHER: [
    { key: "/teacher/classes", label: "Lớp giảng dạy", icon: <TeamOutlined /> },
    { key: "/teacher/schedule", label: "Thời khóa biểu", icon: <ScheduleOutlined /> },
    { key: "/teacher/notifications", label: "Thông báo", icon: <BellOutlined /> },
  ],
  STUDENT: [
    { key: "/student/register", label: "Đăng ký học phần", icon: <FormOutlined /> },
    { key: "/student/classes", label: "Lớp của tôi", icon: <TeamOutlined /> },
    { key: "/student/schedule", label: "Thời khóa biểu", icon: <ScheduleOutlined /> },
    { key: "/student/grades", label: "Bảng điểm", icon: <TrophyOutlined /> },
    { key: "/student/notifications", label: "Thông báo", icon: <BellOutlined /> },
  ],
};

export const homePath = {
  ADMIN: "/admin",
  TEACHER: "/teacher/classes",
  STUDENT: "/student/classes",
};

export const roleLabel = {
  ADMIN: "Quản trị viên",
  TEACHER: "Giáo viên",
  STUDENT: "Sinh viên",
};