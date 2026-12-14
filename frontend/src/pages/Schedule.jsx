import { useEffect, useState } from "react";
import { Alert, App, Card, Empty, Select, Spin } from "antd";
import dayjs from "dayjs";
import api from "../api";
import PageHeader from "../components/PageHeader";
import Timetable from "../components/Timetable";
import { useAuth } from "../context/AuthContext";
import { errMsg, findConflicts } from "../utils";

export default function Schedule() {
  const { user } = useAuth();
  const { message } = App.useApp();
  const isTeacher = user.role === "TEACHER";
  const [semesters, setSemesters] = useState(null);
  const [semesterId, setSemesterId] = useState();
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.get("/semesters")
      .then((r) => {
        const list = r.data;
        const today = dayjs();
        // Mặc định chọn học kỳ đang diễn ra, không có thì lấy học kỳ mới nhất
        const current =
          list.find((s) => !today.isBefore(s.startDate, "day") && !today.isAfter(s.endDate, "day")) ?? list[0];
        setSemesters(list);
        if (current) setSemesterId(current.id);
      })
      .catch((e) => { message.error(errMsg(e)); setSemesters([]); });
  }, [message]);

  useEffect(() => {
    if (!semesterId) return;
    setLoading(true);
    api.get("/classes/timetable", { params: { semesterId } })
      .then((r) => setClasses(r.data))
      .catch((e) => message.error(errMsg(e)))
      .finally(() => setLoading(false));
  }, [semesterId, message]);

  if (semesters === null)
    return <div className="py-20 text-center"><Spin size="large" /></div>;

  if (!semesters.length)
    return (
      <>
        <PageHeader title="Thời khóa biểu" />
        <Card><Empty description="Chưa có học kỳ nào" /></Card>
      </>
    );

  const pairs = findConflicts(classes);

  return (
    <>
      <PageHeader
        title="Thời khóa biểu"
        description={isTeacher ? "Các lớp bạn giảng dạy trong học kỳ." : "Các lớp bạn đã đăng ký trong học kỳ."}
        extra={
          <Select
            value={semesterId} className="w-56"
            options={semesters.map((s) => ({ value: s.id, label: s.name }))}
            onChange={setSemesterId}
          />
        }
      />
      <Card loading={loading}>
        {pairs.length > 0 && (
          <Alert
            type="error" showIcon className="mb-4"
            message="Thời khóa biểu có lớp trùng giờ"
            description={pairs.map((p) => `${p[0]} và ${p[1]}`).join("; ")}
          />
        )}
        {!classes.length && (
          <Alert
            type="info" showIcon className="mb-4"
            message={isTeacher ? "Bạn chưa được phân công lớp nào trong học kỳ này" : "Bạn chưa đăng ký lớp nào trong học kỳ này"}
          />
        )}
        <Timetable classes={classes} showTeacher={!isTeacher} />
      </Card>
    </>
  );
}