import { useEffect, useState } from "react";
import { App, Button, Card, Empty, Spin, Table, Tag } from "antd";
import { useNavigate } from "react-router-dom";
import api from "../../api";
import PageHeader from "../../components/PageHeader";
import StatBox from "../../components/StatBox";
import { errMsg } from "../../utils";

const fmt = (v) => (v == null ? "—" : v.toFixed(2));

export default function Grades() {
  const { message } = App.useApp();
  const navigate = useNavigate();
  const [data, setData] = useState(null);

  useEffect(() => {
    api.get("/transcript")
      .then((r) => setData(r.data))
      .catch((e) => { message.error(errMsg(e)); setData({ semesters: [], overall: {}, passScore: 4 }); });
  }, [message]);

  if (!data) return <div className="py-20 text-center"><Spin size="large" /></div>;

  const { semesters, overall, passScore } = data;

  const columns = [
    { title: "Mã môn", width: 110, render: (_, r) => r.course.code },
    { title: "Tên môn học", render: (_, r) => r.course.name },
    { title: "Lớp", dataIndex: "code", width: 130 },
    { title: "Tín chỉ", width: 80, align: "right", render: (_, r) => r.course.credits },
    {
      title: "Điểm tổng kết", width: 200, align: "right",
      render: (_, r) =>
        r.complete ? (
          <span className={`font-semibold ${r.total < passScore ? "text-red-600" : ""}`}>{r.total.toFixed(2)}</span>
        ) : r.componentCount === 0 ? (
          <span className="text-gray-400">Chưa có cột điểm</span>
        ) : (
          <span className="text-gray-400">Chưa tổng kết ({r.graded}/{r.componentCount} cột điểm)</span>
        ),
    },
    {
      title: "Kết quả", width: 110,
      render: (_, r) =>
        r.complete ? (
          <Tag color={r.passed ? "green" : "red"} bordered={false}>{r.passed ? "Đạt" : "Chưa đạt"}</Tag>
        ) : "—",
    },
  ];

  return (
    <>
      <PageHeader
        title="Bảng điểm"
        description="Điểm tổng kết các lớp bạn đã đăng ký, theo thang điểm 10."
      />

      {!semesters.length ? (
        <Card>
          <Empty description="Bạn chưa đăng ký lớp nào nên chưa có bảng điểm">
            <Button type="primary" onClick={() => navigate("/student/register")}>Đăng ký học phần</Button>
          </Empty>
        </Card>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3 mb-4">
            <StatBox
              label="Điểm trung bình tích lũy" value={fmt(overall.average)}
              hint="Trung bình theo tín chỉ, thang điểm 10"
            />
            <StatBox label="Tín chỉ đạt" value={overall.earnedCredits ?? 0} hint={`Học phần từ ${passScore} điểm trở lên`} />
            <StatBox
              label="Lớp đã có điểm tổng kết" value={`${overall.counted ?? 0}/${overall.classCount ?? 0}`}
            />
          </div>

          <div className="space-y-4">
            {semesters.map((s) => (
              <Card
                key={s.id} title={s.name}
                extra={
                  <span className="text-sm text-gray-500">
                    {s.counted
                      ? `Điểm trung bình học kỳ: ${fmt(s.average)}, tín chỉ đạt: ${s.earnedCredits}`
                      : "Chưa có điểm tổng kết"}
                  </span>
                }
              >
                <Table
                  rowKey="id" size="small" columns={columns} dataSource={s.classes}
                  pagination={false} scroll={{ x: 720 }}
                  onRow={(r) => ({
                    onClick: () => navigate(`/classes/${r.id}?tab=grades`),
                    style: { cursor: "pointer" },
                  })}
                />
              </Card>
            ))}
          </div>
        </>
      )}
    </>
  );
}