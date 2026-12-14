import { useCallback, useEffect, useState } from "react";
import {
  App, Button, Card, Form, Input, InputNumber, Popconfirm, Select, Space, Table, Tooltip, Typography,
} from "antd";
import {
  PlusOutlined, EditOutlined, DeleteOutlined, UploadOutlined, MinusCircleOutlined,
} from "@ant-design/icons";
import api from "../../api";
import PageHeader from "../../components/PageHeader";
import FormModal from "../../components/FormModal";
import ImportModal from "../../components/ImportModal";
import { errMsg } from "../../utils";
import { useNavigate } from "react-router-dom";

const dayLabel = (d) => (d === 8 ? "Chủ nhật" : `Thứ ${d}`);
const dayOptions = [2, 3, 4, 5, 6, 7, 8].map((d) => ({ value: d, label: dayLabel(d) }));
const filterLabel = (input, option) => option.label.toLowerCase().includes(input.toLowerCase());

export default function Classes() {
  const { message } = App.useApp();
  const [data, setData] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState({ page: 1, pageSize: 10, search: "", semesterId: "" });
  const [opts, setOpts] = useState({ courses: [], teachers: [], semesters: [] });
  const [modal, setModal] = useState({ open: false, record: null });
  const [importing, setImporting] = useState(false);
  const navigate = useNavigate();

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/classes", { params: query });
      setData(res.data.items);
      setTotal(res.data.total);
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [query, message]);

  useEffect(() => { fetchData(); }, [fetchData]);
  useEffect(() => {
    api.get("/classes/options").then((r) => setOpts(r.data)).catch(() => {});
  }, [importing, modal.open]);

  const remove = async (id) => {
    try {
      message.success((await api.delete(`/classes/${id}`)).data.message);
      fetchData();
    } catch (e) {
      message.error(errMsg(e));
    }
  };

  const columns = [
    {
      title: "Mã lớp", dataIndex: "code", width: 130,
      render: (v, r) => (
        <Typography.Link className="font-medium" onClick={() => navigate(`/classes/${r.id}`)}>
          {v}
        </Typography.Link>
      ),
    },
    {
      title: "Môn học",
      render: (_, r) => (
        <div>
          <div className="font-medium">{r.course.name}</div>
          <div className="text-gray-400 text-xs">{r.course.code}, {r.course.credits} tín chỉ</div>
        </div>
      ),
    },
    { title: "Học kỳ", width: 150, render: (_, r) => r.semester.name },
    { title: "Giáo viên", width: 170, render: (_, r) => r.teacher.fullName },
    {
      title: "Sĩ số", width: 90, align: "right",
      render: (_, r) => `${r.enrolled}/${r.capacity}`,
    },
    {
      title: "Lịch học", width: 230,
      render: (_, r) =>
        r.slots.map((s) => (
          <div key={s.id}>
            {dayLabel(s.dayOfWeek)}, tiết {s.startPeriod}-{s.endPeriod}
            {s.room ? `, phòng ${s.room}` : ""}
          </div>
        )),
    },
    {
      title: "Thao tác", width: 100, fixed: "right",
      render: (_, r) => (
        <Space size={4}>
          <Tooltip title="Sửa">
            <Button type="text" icon={<EditOutlined />} onClick={() => setModal({ open: true, record: r })} />
          </Tooltip>
          <Popconfirm
            title="Xóa lớp này?" okText="Xóa" cancelText="Hủy"
            okButtonProps={{ danger: true }} onConfirm={() => remove(r.id)}
          >
            <Tooltip title="Xóa"><Button type="text" danger icon={<DeleteOutlined />} /></Tooltip>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Lớp môn học"
        description="Quản lý lớp, giáo viên giảng dạy và lịch học hằng tuần."
        extra={
          <>
            <Button icon={<UploadOutlined />} onClick={() => setImporting(true)}>Nhập từ Excel</Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setModal({ open: true, record: null })}>
              Thêm lớp
            </Button>
          </>
        }
      />

      <Card>
        <div className="flex flex-wrap gap-3 mb-4">
          <Input.Search
            allowClear placeholder="Tìm theo mã lớp, tên môn, giáo viên" className="max-w-sm"
            onSearch={(v) => setQuery((q) => ({ ...q, search: v, page: 1 }))}
          />
          <Select
            allowClear placeholder="Tất cả học kỳ" className="w-56"
            options={opts.semesters.map((s) => ({ value: s.id, label: s.name }))}
            onChange={(v) => setQuery((q) => ({ ...q, semesterId: v ?? "", page: 1 }))}
          />
        </div>

        <Table
          rowKey="id" columns={columns} dataSource={data} loading={loading}
          scroll={{ x: 1000 }}
          locale={{ emptyText: "Không có lớp môn học phù hợp" }}
          pagination={{
            current: query.page, pageSize: query.pageSize, total,
            showSizeChanger: true, showTotal: (t) => `Tổng ${t} lớp`,
          }}
          onChange={(p) => setQuery((q) => ({ ...q, page: p.current, pageSize: p.pageSize }))}
        />
      </Card>

      <FormModal
        open={modal.open} record={modal.record} title="lớp môn học" endpoint="/classes" width={760}
        defaults={{ capacity: 60, slots: [{ dayOfWeek: 2, startPeriod: 1, endPeriod: 3 }] }}
        onClose={() => setModal({ open: false, record: null })}
        onSaved={() => { setModal({ open: false, record: null }); fetchData(); }}
      >
        <div className="grid grid-cols-2 gap-x-4">
          <Form.Item name="code" label="Mã lớp" rules={[{ required: true, message: "Nhập mã lớp" }]}>
            <Input placeholder="IT3090-01" />
          </Form.Item>
          <Form.Item name="semesterId" label="Học kỳ" rules={[{ required: true, message: "Chọn học kỳ" }]}>
            <Select
              placeholder="Chọn học kỳ"
              options={opts.semesters.map((s) => ({ value: s.id, label: s.name }))}
            />
          </Form.Item>
          <Form.Item name="courseId" label="Môn học" rules={[{ required: true, message: "Chọn môn học" }]}>
            <Select
              showSearch placeholder="Chọn môn học" filterOption={filterLabel}
              options={opts.courses.map((c) => ({ value: c.id, label: `${c.code} - ${c.name}` }))}
            />
          </Form.Item>
          <Form.Item name="teacherId" label="Giáo viên" rules={[{ required: true, message: "Chọn giáo viên" }]}>
            <Select
              showSearch placeholder="Chọn giáo viên" filterOption={filterLabel}
              options={opts.teachers.map((t) => ({ value: t.id, label: `${t.fullName} (${t.username})` }))}
            />
          </Form.Item>
          <Form.Item name="capacity" label="Sĩ số tối đa" rules={[{ required: true, message: "Nhập sĩ số tối đa" }]}>
            <InputNumber min={1} max={500} precision={0} className="w-full" />
          </Form.Item>
        </div>

        <div className="font-medium mb-2">Lịch học hằng tuần</div>
        <Form.List name="slots">
          {(fields, { add, remove }) => (
            <>
              {fields.map(({ key, name, ...rest }) => (
                <div key={key} className="grid grid-cols-[130px_100px_100px_1fr_32px] gap-2 items-start">
                  <Form.Item {...rest} name={[name, "dayOfWeek"]} rules={[{ required: true, message: "Chọn thứ" }]}>
                    <Select options={dayOptions} />
                  </Form.Item>
                  <Form.Item {...rest} name={[name, "startPeriod"]} rules={[{ required: true, message: "Nhập tiết" }]}>
                    <InputNumber min={1} max={12} precision={0} placeholder="Từ tiết" className="w-full" />
                  </Form.Item>
                  <Form.Item {...rest} name={[name, "endPeriod"]} rules={[{ required: true, message: "Nhập tiết" }]}>
                    <InputNumber min={1} max={12} precision={0} placeholder="Đến tiết" className="w-full" />
                  </Form.Item>
                  <Form.Item {...rest} name={[name, "room"]}>
                    <Input placeholder="Phòng học" />
                  </Form.Item>
                  <Button
                    type="text" danger icon={<MinusCircleOutlined />}
                    disabled={fields.length === 1} onClick={() => remove(name)}
                  />
                </div>
              ))}
              <Button type="dashed" icon={<PlusOutlined />} onClick={() => add({ dayOfWeek: 2, startPeriod: 1, endPeriod: 3 })}>
                Thêm buổi học
              </Button>
            </>
          )}
        </Form.List>
      </FormModal>

      <ImportModal
        open={importing}
        title="lớp môn học"
        endpoint="/classes"
        templateFile="mau-nhap-lop-mon-hoc.xlsx"
        onClose={() => setImporting(false)}
        onDone={fetchData}
      />
    </>
  );
}