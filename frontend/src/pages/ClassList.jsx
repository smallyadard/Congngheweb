import { useCallback, useEffect, useState } from "react";
import { App, Button, Empty, Input, Pagination, Select, Spin, Tag } from "antd";
import { useNavigate } from "react-router-dom";
import api from "../api";
import PageHeader from "../components/PageHeader";
import { useAuth } from "../context/AuthContext";
import { classColor, errMsg, slotText } from "../utils";

export default function ClassList() {
  const { user } = useAuth();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const isTeacher = user.role === "TEACHER";

  const [semesters, setSemesters] = useState([]);
  const [query, setQuery] = useState({ page: 1, pageSize: 12, search: "", semesterId: "" });
  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get("/semesters").then((r) => setSemesters(r.data)).catch(() => {});
  }, []);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      setData((await api.get("/classes", { params: query })).data);
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [query, message]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const filtered = query.search || query.semesterId;

  return (
    <>
      <PageHeader
        title={isTeacher ? "Lớp giảng dạy" : "Lớp của tôi"}
        description={isTeacher ? "Các lớp bạn được phân công giảng dạy." : "Các lớp bạn đã đăng ký học."}
      />

      <div className="flex flex-wrap gap-3 mb-4">
        <Input.Search
          allowClear placeholder="Tìm theo mã lớp hoặc tên môn" className="max-w-sm"
          onSearch={(v) => setQuery((q) => ({ ...q, search: v, page: 1 }))}
        />
        <Select
          allowClear placeholder="Tất cả học kỳ" className="w-56"
          options={semesters.map((s) => ({ value: s.id, label: s.name }))}
          onChange={(v) => setQuery((q) => ({ ...q, semesterId: v ?? "", page: 1 }))}
        />
      </div>

      <Spin spinning={loading}>
        {!data.items.length && !loading ? (
          <div className="bg-white rounded-lg py-16">
            <Empty
              description={
                filtered ? "Không có lớp phù hợp"
                : isTeacher ? "Bạn chưa được phân công lớp nào"
                : "Bạn chưa đăng ký lớp nào"
              }
            >
              {!isTeacher && !filtered && (
                <Button type="primary" onClick={() => navigate("/student/register")}>
                  Đăng ký học phần
                </Button>
              )}
            </Empty>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {data.items.map((c) => (
              <div
                key={c.id}
                role="link"
                tabIndex={0}
                onClick={() => navigate(`/classes/${c.id}`)}
                onKeyDown={(e) => e.key === "Enter" && navigate(`/classes/${c.id}`)}
                className="bg-white rounded-lg border border-gray-200 overflow-hidden cursor-pointer transition-colors hover:border-teal-600 focus-visible:outline-2 focus-visible:outline-teal-600"
              >
                <div className="h-1.5" style={{ background: classColor(c.courseId) }} />
                <div className="p-4">
                  <div className="font-semibold text-base leading-snug">{c.course.name}</div>
                  <div className="text-gray-500 text-sm mt-0.5">
                    {c.code}, {c.course.credits} tín chỉ
                  </div>
                  <div className="mt-3 space-y-1 text-sm text-gray-600">
                    {c.slots.map((s) => <div key={s.id}>{slotText(s)}</div>)}
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-2 text-sm text-gray-500">
                    <span className="truncate">
                      {isTeacher ? `${c.enrolled}/${c.capacity} sinh viên` : c.teacher.fullName}
                    </span>
                    <Tag bordered={false} style={{ margin: 0 }}>{c.semester.name}</Tag>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Spin>

      {data.total > query.pageSize && (
        <div className="flex justify-end mt-4">
          <Pagination
            current={query.page} pageSize={query.pageSize} total={data.total} showSizeChanger={false}
            onChange={(page) => setQuery((q) => ({ ...q, page }))}
          />
        </div>
      )}
    </>
  );
}