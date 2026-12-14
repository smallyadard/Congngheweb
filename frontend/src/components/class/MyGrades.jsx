import { useEffect, useState } from "react";
import { App, Card, Empty, Spin, Table, Tag } from "antd";
import api from "../../api";
import { errMsg } from "../../utils";

export default function MyGrades({ cls }) {
  const { message } = App.useApp();
  const [data, setData] = useState(null);

  useEffect(() => {
    api.get(`/classes/${cls.id}/my-grades`)
      .then((r) => setData(r.data))
      .catch((e) => { message.error(errMsg(e)); setData({ components: [] }); });
  }, [cls.id, message]);

  if (!data) return <div className="py-16 text-center"><Spin /></div>;

  if (!data.components.length)
    return (
      <Card className="max-w-3xl">
        <Empty description="Giáo viên chưa thiết lập cột điểm cho lớp này" />
      </Card>
    );

  const { total, complete, passScore } = data;
  const missing = data.components.length - data.graded;
  const reason = !data.weightOk
    ? "Giáo viên chưa phân bổ đủ 100% trọng số cho các cột điểm."
    : `Còn ${missing} cột điểm chưa có điểm.`;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start max-w-5xl">
      <Card title="Điểm thành phần">
        <Table
          rowKey="id" pagination={false} dataSource={data.components}
          columns={[
            { title: "Cột điểm", dataIndex: "name" },
            { title: "Trọng số", width: 110, align: "right", render: (_, c) => `${c.weight}%` },
            {
              title: "Điểm", width: 120, align: "right",
              render: (_, c) =>
                c.score == null
                  ? <Tag bordered={false} style={{ margin: 0 }}>Chưa có</Tag>
                  : <span className="font-medium">{c.score.toFixed(2)}</span>,
            },
          ]}
        />
      </Card>

      <Card title="Điểm tổng kết">
        {total == null ? (
          <>
            <div className="text-3xl font-semibold text-gray-300">—</div>
            <div className="text-sm text-gray-500 mt-2">Bạn chưa có điểm nào trong lớp này.</div>
          </>
        ) : (
          <>
            <div className="flex items-end gap-3">
              <span className={`text-4xl font-semibold ${complete && total < passScore ? "text-red-600" : ""}`}>
                {total.toFixed(2)}
              </span>
              {complete ? (
                <Tag color={total >= passScore ? "green" : "red"} bordered={false} style={{ marginBottom: 6 }}>
                  {total >= passScore ? "Đạt" : "Chưa đạt"}
                </Tag>
              ) : (
                <Tag bordered={false} style={{ marginBottom: 6 }}>Tạm tính</Tag>
              )}
            </div>
            <div className="text-sm text-gray-500 mt-2">
              {complete
                ? `Thang điểm 10, đạt từ ${passScore} điểm trở lên.`
                : `Điểm tạm tính trên các cột đã có điểm. ${reason}`}
            </div>
          </>
        )}
      </Card>
    </div>
  );
}