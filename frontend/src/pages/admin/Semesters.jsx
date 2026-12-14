import { useCallback, useEffect, useState } from "react";
import { App, Button, Card, DatePicker, Form, Input, Popconfirm, Space, Table, Tag, Tooltip } from "antd";
import {
  PlusOutlined, EditOutlined, DeleteOutlined, LockOutlined, UnlockOutlined,
} from "@ant-design/icons";
import dayjs from "dayjs";
import api from "../../api";
import PageHeader from "../../components/PageHeader";
import FormModal from "../../components/FormModal";
import { errMsg } from "../../utils";

const fmt = (d) => dayjs(d).format("DD/MM/YYYY");

export default function Semesters() {
  const { message } = App.useApp();
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [modal, setModal] = useState({ open: false, record: null });

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      setData((await api.get("/semesters")).data);
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const run = async (fn, okText) => {
    try {
      const res = await fn();
      message.success(okText ?? res.data.message);
      fetchData();
    } catch (e) {
      message.error(errMsg(e));
    }
  };

  const columns = [
    { title: "Học kỳ", dataIndex: "name" },
    {
      title: "Thời gian", width: 230,
      render: (_, r) => `${fmt(r.startDate)} đến ${fmt(r.endDate)}`,
    },
    {
      title: "Đăng ký học phần", dataIndex: "isOpen", width: 170,
      render: (v) => <Tag color={v ? "green" : "default"} bordered={false}>{v ? "Đang mở" : "Đã đóng"}</Tag>,
    },
    { title: "Số lớp", dataIndex: "classCount", width: 100, align: "right" },
    {
      title: "Thao tác", width: 140,
      render: (_, r) => (
        <Space size={4}>
          <Tooltip title="Sửa">
            <Button type="text" icon={<EditOutlined />} onClick={() => setModal({ open: true, record: r })} />
          </Tooltip>
          <Popconfirm
            title={r.isOpen ? "Đóng đăng ký học kỳ này?" : "Mở đăng ký học kỳ này?"}
            description={r.isOpen ? "Sinh viên sẽ không thể đăng ký hoặc hủy lớp." : "Sinh viên có thể đăng ký lớp của học kỳ này."}
            okText={r.isOpen ? "Đóng đăng ký" : "Mở đăng ký"} cancelText="Hủy"
            onConfirm={() =>
              run(() => api.patch(`/semesters/${r.id}/status`, { isOpen: !r.isOpen }),
                r.isOpen ? "Đã đóng đăng ký" : "Đã mở đăng ký")
            }
          >
            <Tooltip title={r.isOpen ? "Đóng đăng ký" : "Mở đăng ký"}>
              <Button type="text" icon={r.isOpen ? <LockOutlined /> : <UnlockOutlined />} />
            </Tooltip>
          </Popconfirm>
          <Popconfirm
            title="Xóa học kỳ này?" okText="Xóa" cancelText="Hủy" okButtonProps={{ danger: true }}
            onConfirm={() => run(() => api.delete(`/semesters/${r.id}`))}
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
        title="Học kỳ"
        description="Tạo học kỳ và đóng, mở đăng ký học phần."
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setModal({ open: true, record: null })}>
            Thêm học kỳ
          </Button>
        }
      />
      <Card>
        <Table
          rowKey="id" columns={columns} dataSource={data} loading={loading}
          pagination={{ pageSize: 10, showTotal: (t) => `Tổng ${t} học kỳ` }}
          locale={{ emptyText: "Chưa có học kỳ nào" }}
        />
      </Card>

      <FormModal
        open={modal.open} record={modal.record} title="học kỳ" endpoint="/semesters"
        toForm={(r) => ({ name: r.name, range: [dayjs(r.startDate), dayjs(r.endDate)] })}
        toBody={(v) => ({
          name: v.name,
          startDate: v.range[0].format("YYYY-MM-DD"),
          endDate: v.range[1].format("YYYY-MM-DD"),
        })}
        onClose={() => setModal({ open: false, record: null })}
        onSaved={() => { setModal({ open: false, record: null }); fetchData(); }}
      >
        <Form.Item name="name" label="Tên học kỳ" rules={[{ required: true, message: "Nhập tên học kỳ" }]}>
          <Input placeholder="HK1 2026-2027" />
        </Form.Item>
        <Form.Item name="range" label="Thời gian" rules={[{ required: true, message: "Chọn thời gian học kỳ" }]}>
          <DatePicker.RangePicker
            format="DD/MM/YYYY" className="w-full" placeholder={["Ngày bắt đầu", "Ngày kết thúc"]}
          />
        </Form.Item>
      </FormModal>
    </>
  );
}