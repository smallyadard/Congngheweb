import { useCallback, useEffect, useState } from "react";
import { App, Button, Card, Form, Input, Popconfirm, Space, Table, Tooltip } from "antd";
import { PlusOutlined, EditOutlined, DeleteOutlined } from "@ant-design/icons";
import api from "../../api";
import PageHeader from "../../components/PageHeader";
import FormModal from "../../components/FormModal";
import { errMsg } from "../../utils";

export default function TrainingSystems() {
  const { message } = App.useApp();
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState({ open: false, record: null });

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      setData((await api.get("/training-systems", { params: { search } })).data);
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [search, message]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const remove = async (id) => {
    try {
      message.success((await api.delete(`/training-systems/${id}`)).data.message);
      fetchData();
    } catch (e) {
      message.error(errMsg(e));
    }
  };

  const columns = [
    { title: "Tên hệ đào tạo", dataIndex: "name" },
    { title: "Số khoa", dataIndex: "facultyCount", width: 120, align: "right" },
    { title: "Số sinh viên", dataIndex: "studentCount", width: 140, align: "right" },
    {
      title: "Thao tác", width: 110,
      render: (_, r) => (
        <Space size={4}>
          <Tooltip title="Sửa">
            <Button type="text" icon={<EditOutlined />} onClick={() => setModal({ open: true, record: r })} />
          </Tooltip>
          <Popconfirm
            title="Xóa hệ đào tạo này?" okText="Xóa" cancelText="Hủy"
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
        title="Hệ đào tạo"
        description="Các hệ đào tạo và số sinh viên thuộc từng hệ."
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setModal({ open: true, record: null })}>
            Thêm hệ đào tạo
          </Button>
        }
      />
      <Card>
        <Input.Search
          allowClear placeholder="Tìm theo tên hệ đào tạo" className="max-w-sm mb-4"
          onSearch={setSearch}
        />
        <Table
          rowKey="id" columns={columns} dataSource={data} loading={loading}
          pagination={{ pageSize: 10, showTotal: (t) => `Tổng ${t} hệ đào tạo` }}
          locale={{ emptyText: "Chưa có hệ đào tạo nào" }}
        />
      </Card>

      <FormModal
        open={modal.open} record={modal.record} title="hệ đào tạo" endpoint="/training-systems"
        onClose={() => setModal({ open: false, record: null })}
        onSaved={() => { setModal({ open: false, record: null }); fetchData(); }}
      >
        <Form.Item name="name" label="Tên hệ đào tạo" rules={[{ required: true, message: "Nhập tên hệ đào tạo" }]}>
          <Input placeholder="Ví dụ: Chính quy, Chất lượng cao" />
        </Form.Item>
      </FormModal>
    </>
  );
}