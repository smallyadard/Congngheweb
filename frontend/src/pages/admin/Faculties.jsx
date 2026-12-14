import { useCallback, useEffect, useState } from "react";
import { App, Button, Card, Form, Input, Popconfirm, Select, Space, Table, Tag, Tooltip } from "antd";
import { PlusOutlined, EditOutlined, DeleteOutlined } from "@ant-design/icons";
import api from "../../api";
import PageHeader from "../../components/PageHeader";
import FormModal from "../../components/FormModal";
import { errMsg } from "../../utils";

export default function Faculties() {
  const { message } = App.useApp();
  const [data, setData] = useState([]);
  const [systems, setSystems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState({ open: false, record: null });

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      setData((await api.get("/faculties", { params: { search } })).data);
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [search, message]);

  useEffect(() => { fetchData(); }, [fetchData]);
  useEffect(() => {
    api.get("/training-systems").then((r) => setSystems(r.data)).catch(() => {});
  }, []);

  const remove = async (id) => {
    try {
      message.success((await api.delete(`/faculties/${id}`)).data.message);
      fetchData();
    } catch (e) {
      message.error(errMsg(e));
    }
  };

  const columns = [
    { title: "Mã khoa", dataIndex: "code", width: 120 },
    { title: "Tên khoa", dataIndex: "name" },
    {
      title: "Hệ đào tạo", dataIndex: "trainingSystems",
      render: (list) =>
        list.length ? list.map((s) => <Tag key={s.id} bordered={false} color="cyan">{s.name}</Tag>) : "—",
    },
    { title: "Số sinh viên", dataIndex: "studentCount", width: 140, align: "right" },
    {
      title: "Thao tác", width: 110,
      render: (_, r) => (
        <Space size={4}>
          <Tooltip title="Sửa">
            <Button type="text" icon={<EditOutlined />} onClick={() => setModal({ open: true, record: r })} />
          </Tooltip>
          <Popconfirm
            title="Xóa khoa này?" okText="Xóa" cancelText="Hủy"
            okButtonProps={{ danger: true }} onConfirm={() => remove(r.id)}
          >
            <Tooltip title="Xóa"><Button type="text" danger icon={<DeleteOutlined />} /></Tooltip>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const editing = modal.record && {
    ...modal.record,
    trainingSystemIds: modal.record.trainingSystems.map((s) => s.id),
  };

  return (
    <>
      <PageHeader
        title="Khoa"
        description="Các khoa, hệ đào tạo của từng khoa và số sinh viên."
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setModal({ open: true, record: null })}>
            Thêm khoa
          </Button>
        }
      />
      <Card>
        <Input.Search
          allowClear placeholder="Tìm theo tên khoa hoặc tên hệ đào tạo" className="max-w-sm mb-4"
          onSearch={setSearch}
        />
        <Table
          rowKey="id" columns={columns} dataSource={data} loading={loading}
          pagination={{ pageSize: 10, showTotal: (t) => `Tổng ${t} khoa` }}
          locale={{ emptyText: "Không có khoa phù hợp" }}
        />
      </Card>

      <FormModal
        open={modal.open} record={editing} title="khoa" endpoint="/faculties" width={560}
        onClose={() => setModal({ open: false, record: null })}
        onSaved={() => { setModal({ open: false, record: null }); fetchData(); }}
      >
        <div className="grid grid-cols-[160px_1fr] gap-x-4">
          <Form.Item name="code" label="Mã khoa" rules={[{ required: true, message: "Nhập mã khoa" }]}>
            <Input placeholder="CNTT" />
          </Form.Item>
          <Form.Item name="name" label="Tên khoa" rules={[{ required: true, message: "Nhập tên khoa" }]}>
            <Input placeholder="Công nghệ thông tin" />
          </Form.Item>
        </div>
        <Form.Item name="trainingSystemIds" label="Hệ đào tạo của khoa">
          <Select
            mode="multiple" allowClear placeholder="Chọn một hoặc nhiều hệ đào tạo"
            options={systems.map((s) => ({ value: s.id, label: s.name }))}
          />
        </Form.Item>
        <Form.Item name="description" label="Mô tả">
          <Input.TextArea rows={3} />
        </Form.Item>
      </FormModal>
    </>
  );
}