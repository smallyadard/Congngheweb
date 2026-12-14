import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert, App, Button, Card, Descriptions, Drawer, Input, Modal, Popconfirm, Select, Table, Tag, Tooltip,
} from "antd";
import { DeleteOutlined, EyeOutlined, UserAddOutlined } from "@ant-design/icons";
import api from "../../api";
import { useAuth } from "../../context/AuthContext";
import { errMsg, fmtDate } from "../../utils";

/* ---------- Thêm sinh viên vào lớp ---------- */
function AddStudentsModal({ open, cls, free, onClose, onDone }) {
  const { message } = App.useApp();
  const [selected, setSelected] = useState([]);
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);
  const timer = useRef();

  const load = useCallback(async (search = "") => {
    setLoading(true);
    try {
      const res = await api.get(`/classes/${cls.id}/students/candidates`, { params: { search } });
      setOptions(res.data.map((s) => ({ value: s.id, label: `${s.username} - ${s.fullName}` })));
    } catch {
      setOptions([]);
    } finally {
      setLoading(false);
    }
  }, [cls.id]);

  useEffect(() => { if (open) load(); }, [open, load]);

  const submit = async () => {
    setSaving(true);
    try {
      const res = await api.post(`/classes/${cls.id}/students`, {
        studentIds: selected.map((s) => s.value),
      });
      if (res.data.failed === 0) {
        message.success(`Đã thêm ${res.data.added} sinh viên vào lớp`);
        onDone();
        onClose();
      } else {
        setResult(res.data);
        if (res.data.added) onDone();
      }
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Thêm sinh viên vào lớp"
      open={open}
      onCancel={onClose}
      width={620}
      destroyOnHidden
      afterClose={() => { setSelected([]); setResult(null); setOptions([]); }}
      footer={
        result ? (
          <Button type="primary" onClick={onClose}>Đóng</Button>
        ) : (
          <>
            <Button onClick={onClose}>Hủy</Button>
            <Button type="primary" disabled={!selected.length} loading={saving} onClick={submit}>
              {selected.length ? `Thêm ${selected.length} sinh viên` : "Thêm vào lớp"}
            </Button>
          </>
        )
      }
    >
      {!result ? (
        <div className="mt-4 space-y-3">
          <div className="text-sm text-gray-500">
            Lớp còn {free} chỗ trống. Sinh viên trùng giờ hoặc đã học môn này ở lớp khác trong học kỳ sẽ không được thêm.
          </div>
          <Select
            mode="multiple" labelInValue className="w-full"
            placeholder="Tìm theo mã hoặc tên sinh viên"
            value={selected} onChange={setSelected}
            options={options} loading={loading} filterOption={false}
            notFoundContent="Không tìm thấy sinh viên phù hợp"
            onSearch={(v) => {
              clearTimeout(timer.current);
              timer.current = setTimeout(() => load(v), 300);
            }}
          />
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          <Alert
            showIcon type={result.added ? "warning" : "error"}
            message={`Đã thêm ${result.added} sinh viên, ${result.failed} sinh viên chưa được thêm`}
          />
          <Table
            size="small" rowKey="studentId" dataSource={result.errors} pagination={false}
            scroll={{ y: 240 }}
            columns={[
              { title: "Sinh viên", dataIndex: "name", width: 220 },
              { title: "Lý do", dataIndex: "message" },
            ]}
          />
        </div>
      )}
    </Modal>
  );
}

/* ---------- Danh sách sinh viên ---------- */
export default function StudentsTab({ cls, onChanged }) {
  const { user } = useAuth();
  const { message } = App.useApp();
  const manager = user.role === "ADMIN" || (user.role === "TEACHER" && cls.teacherId === user.id);

  const [query, setQuery] = useState({ page: 1, pageSize: 20, search: "" });
  const [data, setData] = useState({ items: [], total: 0, enrolled: cls.enrolled, capacity: cls.capacity });
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [viewing, setViewing] = useState(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      setData((await api.get(`/classes/${cls.id}/students`, { params: query })).data);
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [cls.id, query, message]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const changed = () => { fetchData(); onChanged?.(); };

  const remove = async (s) => {
    try {
      message.success((await api.delete(`/classes/${cls.id}/students/${s.id}`)).data.message);
      changed();
    } catch (e) {
      message.error(errMsg(e));
    }
  };

  const columns = manager
    ? [
        { title: "Mã SV", dataIndex: "username", width: 120 },
        { title: "Họ và tên", dataIndex: "fullName" },
        { title: "Khoa", render: (_, s) => s.faculty?.name ?? "—" },
        { title: "Hệ đào tạo", render: (_, s) => s.trainingSystem?.name ?? "—" },
        { title: "Email", dataIndex: "email", ellipsis: true, render: (v) => v || "—" },
        {
          title: "Thao tác", width: 110,
          render: (_, s) => (
            <>
              <Tooltip title="Xem thông tin">
                <Button type="text" icon={<EyeOutlined />} onClick={() => setViewing(s)} />
              </Tooltip>
              <Popconfirm
                title="Xóa sinh viên khỏi lớp?"
                description={
                  s.gradeCount > 0
                    ? `${s.fullName} đã có ${s.gradeCount} điểm trong lớp, các điểm này cũng sẽ bị xóa.`
                    : s.fullName
                }
                okText="Xóa khỏi lớp" cancelText="Hủy" okButtonProps={{ danger: true }}
                onConfirm={() => remove(s)}
              >
                <Tooltip title="Xóa khỏi lớp"><Button type="text" danger icon={<DeleteOutlined />} /></Tooltip>
              </Popconfirm>
            </>
          ),
        },
      ]
    : [{ title: "Họ và tên", dataIndex: "fullName" }];

  const free = Math.max(0, data.capacity - data.enrolled);

  return (
    <div className={manager ? "" : "max-w-2xl"}>
      <Card
        title={manager ? `Sinh viên (${data.enrolled}/${data.capacity})` : `Bạn cùng lớp (${data.enrolled})`}
        extra={
          manager && (
            <Button type="primary" icon={<UserAddOutlined />} disabled={free === 0} onClick={() => setAdding(true)}>
              {free === 0 ? "Lớp đã đủ sĩ số" : "Thêm sinh viên"}
            </Button>
          )
        }
      >
        <Input.Search
          allowClear placeholder={manager ? "Tìm theo mã hoặc tên sinh viên" : "Tìm theo tên"} className="max-w-sm mb-4"
          onSearch={(v) => setQuery((q) => ({ ...q, search: v, page: 1 }))}
        />
        <Table
          rowKey="id" size={manager ? "middle" : "small"} columns={columns}
          dataSource={data.items} loading={loading}
          locale={{ emptyText: query.search ? "Không có sinh viên phù hợp" : "Lớp chưa có sinh viên nào" }}
          pagination={{
            current: query.page, pageSize: query.pageSize, total: data.total,
            showSizeChanger: false, hideOnSinglePage: true,
            showTotal: (t) => `Tổng ${t} sinh viên`,
          }}
          onChange={(p) => setQuery((q) => ({ ...q, page: p.current }))}
        />
      </Card>

      {manager && (
        <>
          <AddStudentsModal
            open={adding} cls={cls} free={free}
            onClose={() => setAdding(false)} onDone={changed}
          />
          <Drawer open={Boolean(viewing)} onClose={() => setViewing(null)} width={420} title={viewing?.fullName}>
            {viewing && (
              <Descriptions
                column={1} size="small" bordered
                items={[
                  { key: "u", label: "Mã sinh viên", children: viewing.username },
                  { key: "e", label: "Email", children: viewing.email || "—" },
                  { key: "p", label: "Số điện thoại", children: viewing.phone || "—" },
                  { key: "d", label: "Ngày sinh", children: viewing.dob ? fmtDate(viewing.dob) : "—" },
                  { key: "a", label: "Địa chỉ", children: viewing.address || "—" },
                  { key: "f", label: "Khoa", children: viewing.faculty?.name ?? "—" },
                  { key: "t", label: "Hệ đào tạo", children: viewing.trainingSystem?.name ?? "—" },
                  { key: "j", label: "Vào lớp ngày", children: fmtDate(viewing.enrolledAt) },
                  {
                    key: "s", label: "Tài khoản",
                    children: (
                      <Tag color={viewing.isActive ? "green" : "default"} bordered={false}>
                        {viewing.isActive ? "Hoạt động" : "Đã khóa"}
                      </Tag>
                    ),
                  },
                ]}
              />
            )}
          </Drawer>
        </>
      )}
    </div>
  );
}