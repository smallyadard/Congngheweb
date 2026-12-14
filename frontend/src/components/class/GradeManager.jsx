import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, App, Button, Card, Empty, Form, Input, InputNumber, Popconfirm, Progress, Table, Tag, Tooltip } from "antd";
import { DeleteOutlined, EditOutlined, PlusOutlined } from "@ant-design/icons";
import api from "../../api";
import FormModal from "../FormModal";
import StatBox from "../StatBox";
import { errMsg } from "../../utils";

const fmt = (v) => (v == null ? "—" : v.toFixed(2));
const round2 = (n) => Math.round(n * 100) / 100;

/* ---------- Ô nhập điểm: lưu khi nhấn Enter hoặc rời ô ---------- */
function ScoreCell({ value, onSave }) {
  const [v, setV] = useState(value ?? null);
  const [error, setError] = useState(false);
  const busy = useRef(false);

  useEffect(() => { setV(value ?? null); }, [value]);

  const commit = async () => {
    const next = v ?? null;
    if (next === (value ?? null) || busy.current) return;
    busy.current = true;
    try {
      await onSave(next);
      setError(false);
    } catch {
      setError(true);
      setV(value ?? null);
    } finally {
      busy.current = false;
    }
  };

  return (
    <InputNumber
      value={v} min={0} max={10} step={0.25} precision={2} controls={false}
      status={error ? "error" : undefined} className="!w-20"
      onChange={setV} onBlur={commit} onPressEnter={commit}
    />
  );
}

function Distribution({ buckets }) {
  const max = Math.max(1, ...buckets.map((b) => b.count));
  return (
    <div className="space-y-1.5">
      {buckets.map((b) => (
        <div key={b.label} className="flex items-center gap-3 text-sm">
          <span className="w-16 shrink-0 text-gray-500">{b.label}</span>
          <div className="flex-1 h-5 rounded bg-gray-100 overflow-hidden">
            <div
              className="h-full rounded"
              style={{ width: `${(b.count / max) * 100}%`, background: b.fail ? "#DC2626" : "#0F766E" }}
            />
          </div>
          <span className="w-8 text-right tabular-nums">{b.count}</span>
        </div>
      ))}
    </div>
  );
}

export default function GradeManager({ cls }) {
  const { message } = App.useApp();
  const base = `/classes/${cls.id}`;

  const [query, setQuery] = useState({ page: 1, pageSize: 20, search: "" });
  const [data, setData] = useState({ components: [], totalWeight: 0, items: [], total: 0 });
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState({ open: false, record: null });
  const timer = useRef();

  const fetchGrades = useCallback(async () => {
    setLoading(true);
    try {
      setData((await api.get(`${base}/grades`, { params: query })).data);
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [base, query, message]);

  const fetchStats = useCallback(async () => {
    try {
      setStats((await api.get(`${base}/grades/stats`)).data);
    } catch { /* thống kê không quan trọng bằng bảng điểm */ }
  }, [base]);

  useEffect(() => { fetchGrades(); }, [fetchGrades]);
  useEffect(() => { fetchStats(); return () => clearTimeout(timer.current); }, [fetchStats]);

  const reloadAll = () => { fetchGrades(); fetchStats(); };

  const saveScore = async (studentId, componentId, score) => {
    try {
      const res = await api.put(`${base}/grades`, { studentId, componentId, score });
      const { scores, total, complete } = res.data;
      setData((d) => ({
        ...d,
        items: d.items.map((it) => (it.id === studentId ? { ...it, scores, total, complete } : it)),
      }));
      clearTimeout(timer.current);
      timer.current = setTimeout(fetchStats, 600);
    } catch (e) {
      message.error(errMsg(e));
      throw e;
    }
  };

  const removeComponent = async (id) => {
    try {
      message.success((await api.delete(`${base}/grade-components/${id}`)).data.message);
      reloadAll();
    } catch (e) {
      message.error(errMsg(e));
    }
  };

  const { components, totalWeight } = data;
  const weightOk = Math.abs(totalWeight - 100) < 0.005;
  const remaining = round2(100 - totalWeight);
  const available = round2(100 - totalWeight + (modal.record?.weight ?? 0));
  const passScore = stats?.passScore ?? 4;

  /* ----- bảng cột điểm ----- */
  const componentColumns = [
    { title: "Cột điểm", dataIndex: "name" },
    { title: "Trọng số", width: 110, align: "right", render: (_, c) => `${c.weight}%` },
    {
      title: "Đã nhập", width: 110, align: "right",
      render: (_, c) => {
        const st = stats?.components.find((x) => x.id === c.id);
        return st ? `${st.graded}/${stats.students}` : "—";
      },
    },
    {
      title: "Điểm trung bình", width: 150, align: "right",
      render: (_, c) => fmt(stats?.components.find((x) => x.id === c.id)?.average),
    },
    {
      title: "Thao tác", width: 100,
      render: (_, c) => (
        <>
          <Tooltip title="Sửa">
            <Button type="text" icon={<EditOutlined />} onClick={() => setModal({ open: true, record: c })} />
          </Tooltip>
          <Popconfirm
            title="Xóa cột điểm này?"
            description="Tất cả điểm đã nhập ở cột này cũng sẽ bị xóa."
            okText="Xóa" cancelText="Hủy" okButtonProps={{ danger: true }}
            onConfirm={() => removeComponent(c.id)}
          >
            <Tooltip title="Xóa"><Button type="text" danger icon={<DeleteOutlined />} /></Tooltip>
          </Popconfirm>
        </>
      ),
    },
  ];

  /* ----- bảng nhập điểm ----- */
  const matrixColumns = [
    { title: "Mã SV", dataIndex: "username", width: 110, fixed: "left" },
    { title: "Họ và tên", dataIndex: "fullName", width: 200, fixed: "left" },
    ...components.map((c) => ({
      key: `c${c.id}`, width: 120,
      title: (
        <div>
          <div>{c.name}</div>
          <div className="text-xs font-normal text-gray-400">{c.weight}%</div>
        </div>
      ),
      render: (_, r) => <ScoreCell value={r.scores[c.id]} onSave={(v) => saveScore(r.id, c.id, v)} />,
    })),
    {
      title: "Tổng kết", width: 150, fixed: "right",
      render: (_, r) =>
        r.total == null ? "—" : (
          <span className="inline-flex items-center gap-2">
            <span className={`font-semibold ${r.complete && r.total < passScore ? "text-red-600" : ""}`}>
              {r.total.toFixed(2)}
            </span>
            {!r.complete && <Tag bordered={false} style={{ margin: 0 }}>Tạm tính</Tag>}
          </span>
        ),
    },
  ];

  return (
    <div className="space-y-4">
      {/* Tổng quan */}
      <Card title="Tổng quan điểm số">
        {!stats || stats.students === 0 ? (
          <Empty description="Lớp chưa có sinh viên nên chưa có thống kê" />
        ) : (
          <>
            {!stats.weightOk && (
              <Alert
                type="warning" showIcon className="mb-4"
                message={`Tổng trọng số các cột điểm hiện là ${stats.totalWeight}%`}
                description="Cần phân bổ đúng 100% thì mới tính được điểm tổng kết cho sinh viên."
              />
            )}
            <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
              <StatBox label="Sinh viên" value={stats.students} />
              <StatBox label="Đã có điểm tổng kết" value={`${stats.complete}/${stats.students}`} />
              <StatBox label="Điểm trung bình" value={fmt(stats.average)} />
              <StatBox
                label="Cao nhất / thấp nhất"
                value={stats.complete ? `${fmt(stats.highest)} / ${fmt(stats.lowest)}` : "—"}
              />
              <StatBox
                label="Đạt" value={stats.complete ? `${stats.passed}/${stats.complete}` : "—"}
                hint={`Từ ${stats.passScore} điểm trở lên`}
              />
            </div>
            {stats.complete > 0 ? (
              <div className="mt-5 max-w-xl">
                <div className="text-sm font-medium mb-2">Phân bố điểm tổng kết</div>
                <Distribution buckets={stats.buckets} />
              </div>
            ) : (
              <div className="mt-4 text-sm text-gray-500">
                Thống kê phân bố sẽ hiện khi có sinh viên đủ điểm mọi cột.
              </div>
            )}
          </>
        )}
      </Card>

      {/* Cột điểm */}
      <Card
        title="Cột điểm và trọng số"
        extra={
          <Button type="primary" icon={<PlusOutlined />} disabled={weightOk} onClick={() => setModal({ open: true, record: null })}>
            Thêm cột điểm
          </Button>
        }
      >
        <div className="mb-4 max-w-xl">
          <div className="flex justify-between text-sm mb-1">
            <span>Tổng trọng số</span>
            <span className={weightOk ? "text-teal-700 font-medium" : "text-amber-600 font-medium"}>
              {totalWeight}/100%
            </span>
          </div>
          <Progress percent={Math.min(100, totalWeight)} showInfo={false} status={weightOk ? "success" : "active"} />
          {!weightOk && (
            <div className="text-xs text-gray-500 mt-1">
              Còn {remaining}% chưa phân bổ. Cần đủ 100% để tính điểm tổng kết.
            </div>
          )}
        </div>
        <Table
          rowKey="id" size="small" columns={componentColumns} dataSource={components}
          pagination={false}
          locale={{ emptyText: "Chưa có cột điểm. Hãy thêm các cột như Chuyên cần, Giữa kỳ, Cuối kỳ." }}
        />
      </Card>

      {/* Bảng nhập điểm */}
      <Card
        title="Bảng điểm lớp"
        extra={
          <Input.Search
            allowClear placeholder="Tìm theo mã hoặc tên sinh viên" className="!w-72"
            onSearch={(v) => setQuery((q) => ({ ...q, search: v, page: 1 }))}
          />
        }
      >
        {!components.length ? (
          <Empty description="Thêm cột điểm ở trên để bắt đầu nhập điểm" />
        ) : (
          <>
            <div className="text-sm text-gray-500 mb-3">
              Nhập điểm từ 0 đến 10, nhấn Enter hoặc bấm ra ngoài để lưu. Xóa trống ô để xóa điểm.
            </div>
            <Table
              rowKey="id" columns={matrixColumns} dataSource={data.items} loading={loading}
              scroll={{ x: "max-content" }}
              locale={{ emptyText: query.search ? "Không có sinh viên phù hợp" : "Lớp chưa có sinh viên nào" }}
              pagination={{
                current: query.page, pageSize: query.pageSize, total: data.total,
                showSizeChanger: false, hideOnSinglePage: true,
                showTotal: (t) => `Tổng ${t} sinh viên`,
              }}
              onChange={(p) => setQuery((q) => ({ ...q, page: p.current }))}
            />
          </>
        )}
      </Card>

      <FormModal
        open={modal.open} record={modal.record} title="cột điểm" endpoint={`${base}/grade-components`}
        defaults={{ weight: remaining > 0 ? remaining : undefined }}
        onClose={() => setModal({ open: false, record: null })}
        onSaved={() => { setModal({ open: false, record: null }); reloadAll(); }}
      >
        <Form.Item name="name" label="Tên cột điểm" rules={[{ required: true, message: "Nhập tên cột điểm" }]}>
          <Input maxLength={60} placeholder="Giữa kỳ" />
        </Form.Item>
        <Form.Item
          name="weight" label="Trọng số (%)"
          extra={`Còn tối đa ${available}% có thể phân bổ.`}
          rules={[{ required: true, message: "Nhập trọng số" }]}
        >
          <InputNumber min={0.01} max={100} precision={2} className="!w-full" />
        </Form.Item>
      </FormModal>
    </div>
  );
}