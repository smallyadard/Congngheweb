import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./context/AuthContext";
import ProtectedRoute from "./components/ProtectedRoute";
import MainLayout from "./layouts/MainLayout";
import Login from "./pages/Login";
import Placeholder from "./pages/Placeholder";
import { menus, homePath } from "./config/menus.jsx";
import Users from "./pages/admin/Users";
import Faculties from "./pages/admin/Faculties";
import TrainingSystems from "./pages/admin/TrainingSystems";
import Courses from "./pages/admin/Courses";
import Semesters from "./pages/admin/Semesters";
import Classes from "./pages/admin/Classes";
import Register from "./pages/student/Register";
import Schedule from "./pages/Schedule";
import ClassList from "./pages/ClassList";
import ClassDetail from "./pages/ClassDetail";
import Notifications from "./pages/Notifications";
import Grades from "./pages/student/Grades";
import Dashboard from "./pages/admin/Dashboard";
import ProfileSettings from "./pages/admin/ProfileSettings";
import Profile from "./pages/Profile";


const pages = {
  "/admin/users": <Users />,
  "/admin/faculties": <Faculties />,
  "/admin/training-systems": <TrainingSystems />,
  "/admin/courses": <Courses />,
  "/admin/semesters": <Semesters />,
  "/admin/classes": <Classes />,
  "/student/register": <Register />,
  "/student/schedule": <Schedule />,
  "/teacher/schedule": <Schedule />,
  "/teacher/classes": <ClassList />,
  "/student/classes": <ClassList />,
  "/admin/notifications": <Notifications />,
  "/teacher/notifications": <Notifications />,
  "/student/notifications": <Notifications />,
  "/student/grades": <Grades />,
  "/admin": <Dashboard />,
  "/admin/profile-settings": <ProfileSettings />,
};

function HomeRedirect() {
  const { user } = useAuth();
  return <Navigate to={homePath[user.role]} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />

      <Route element={<ProtectedRoute />}>
        <Route path="/" element={<HomeRedirect />} />

        <Route element={<MainLayout />}>
          <Route path="/profile" element={<Profile />} />
          <Route path="/classes/:id" element={<ClassDetail />} />
          {Object.keys(menus).map((role) => (
            <Route key={role} element={<ProtectedRoute roles={[role]} />}>
              {menus[role].map((m) => (
                <Route
                  key={m.key}
                  path={m.key}
                  element={pages[m.key] ?? <Placeholder title={m.label} />}
                />
              ))}
            </Route>
          ))}
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}