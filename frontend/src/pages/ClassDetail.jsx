import { useEffect, useState } from "react";
import { Button, Card, Empty, Result, Spin, Tabs, Tag } from "antd";
import { ArrowLeftOutlined } from "@ant-design/icons";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import api from "../api";
import Feed from "../components/class/Feed";
import { useAuth } from "../context/AuthContext";
import { classColor, errMsg, slotText } from "../utils";
import ClassSchedule from "../components/class/ClassSchedule";
import StudentsTab from "../components/class/StudentsTab";
import GradeManager from "../components/class/GradeManager";
import MyGrades from "../components/class/MyGrades";
import DocumentsTab from "../components/class/DocumentsTab";

const backPath = { ADMIN: "/admin/classes", TEACHER: "/teacher/classes", STUDENT: "/student/classes" };

const Coming = () => (
  <div className="py-12"><Empty description="Chức năng này đang được xây dựng" /></div>
);

function Info({ label, children }) {
  return (
    <div>
      <div className="text-xs text-gray-400 mb-0.5">{label}</div>
      <div className="font-medium">{children}</div>
    </div>
  );
}

export default function ClassDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [cls, setCls] = useState(null);
  const [error, setError] = useState(null);
  const reloadCls = () =>
  api.get(`/classes/${id}`).then((r) => setCls(r.data)).catch(() => {});

  useEffect(() => {
    setCls(null);
    setError(null);
    api.get(`/classes/${id}`)
      .then((r) => setCls(r.data))
      .catch((e) => setError({ status: e.response?.status, message: errMsg(e) }));
  }, [id]);

  const back = (
    <Button type="link" icon={<ArrowLeftOutlined />} className="!px-0 mb-2" onClick={() => navigate(backPath[user.role])}>
      Danh sách lớp
    </Button>
  );

  if (error)
    return (
      <Card>
        <Result
          status={error.status === 403 ? "403" : error.status === 404 ? "404" : "error"}
          title={error.status === 403 ? "Bạn không thuộc lớp này" : error.status === 404 ? "Không tìm thấy lớp" : "Không tải được lớp"}
          subTitle={error.message}
          extra={<Button type="primary" onClick={() => navigate(backPath[user.role])}>Về danh sách lớp</Button>}
        />
      </Card>
    );

  if (!cls) return <div className="py-20 text-center"><Spin size="large" /></div>;

  const tab = params.get("tab") ?? "feed";
  const manager = user.role === "ADMIN" || (user.role === "TEACHER" && cls.teacherId === user.id);
  return (
    <>
      {back}
      <Card styles={{ body: { padding: 0 } }} className="mb-4 overflow-hidden">
        <div className="h-2" style={{ background: classColor(cls.courseId) }} />
        <div className="p-5">
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <h1 className="text-xl font-semibold m-0">{cls.course.name}</h1>
            <Tag color={cls.semester.isOpen ? "green" : "default"} bordered={false}>
              {cls.semester.name}
            </Tag>
          </div>
          <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
            <Info label="Mã lớp">{cls.code} ({cls.course.code}, {cls.course.credits} tín chỉ)</Info>
            <Info label="Giáo viên">{cls.teacher.fullName}</Info>
            <Info label="Sĩ số">{cls.enrolled}/{cls.capacity} sinh viên</Info>
            <Info label="Lịch học">
              {cls.slots.map((s) => <div key={s.id} className="font-normal text-sm">{slotText(s)}</div>)}
            </Info>
          </div>
        </div>
      </Card>

      <Tabs
        activeKey={tab}
        onChange={(key) => setParams({ tab: key }, { replace: true })}
        items={[
          { key: "feed", label: "Bảng tin", children: <Feed cls={cls} /> },
          { key: "schedule", label: "Lịch học", children: <ClassSchedule cls={cls} /> },
          { key: "docs", label: "Tài liệu", children: <DocumentsTab cls={cls} /> },
          { key: "students", label: "Sinh viên", children: <StudentsTab cls={cls} onChanged={reloadCls} /> },
          { key: "grades", label: "Điểm", children: manager ? <GradeManager cls={cls} /> : <MyGrades cls={cls} /> },
        ]}
      />
    </>
  );
}