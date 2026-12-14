import { useCallback, useEffect, useState } from "react";
import { App, Button, Card, Form, Input, InputNumber, Popconfirm, Space, Table, Tooltip } from "antd";
import { PlusOutlined, EditOutlined, DeleteOutlined } from "@ant-design/icons";
import api from "../../api";
import PageHeader from "../../components/PageHeader";
import FormModal from "../../components/FormModal";
import { errMsg } from "../../utils";
import { UploadOutlined } from "@ant-design/icons"; // gộp vào dòng import icon có sẵn
import ImportModal from "../../components/ImportModal";

export default function Courses() {
  const { message } = App.useApp();
  const [data, setData] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState({ page: 1, pageSize: 10, search: "" });
  const [modal, setModal] = useState({ open: false, record: null });
  const [importing, setImporting] = useState(false);
  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/courses", { params: query });
      setData(res.data.items);
      setTotal(res.data.total);
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [query, message]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const remove = async (id) => {
    try {
      message.success((await api.delete(`/courses/${id}`)).data.message);
      fetchData();
    } catch (e) {
      message.error(errMsg(e));
    }
  };

  const columns = [
    { title: "Mã môn", dataIndex: "code", width: 130 },
    { title: "Tên môn học", dataIndex: "name" },
    { title: "Số tín chỉ", dataIndex: "credits", width: 120, align: "right" },
    { title: "Mô tả", dataIndex: "description", ellipsis: true, render: (v) => v || "—" },
    {
      title: "Thao tác", width: 110,
      render: (_, r) => (
        <Space size={4}>
          <Tooltip title="Sửa">
            <Button type="text" icon={<EditOutlined />} onClick={() => setModal({ open: true, record: r })} />
          </Tooltip>
          <Popconfirm
            title="Xóa môn học này?" okText="Xóa" cancelText="Hủy"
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
        title="Môn học"
        description="Danh sách môn học, số tín chỉ và mô tả."
        extra={
        <>
            <Button icon={<UploadOutlined />} onClick={() => setImporting(true)}>
            Nhập từ Excel
            </Button>
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setModal({ open: true, record: null })}>
            Thêm người dùng
            </Button>
        </>
        }
      />
      <Card>
        <Input.Search
          allowClear placeholder="Tìm theo mã môn hoặc tên môn" className="max-w-sm mb-4"
          onSearch={(v) => setQuery((q) => ({ ...q, search: v, page: 1 }))}
        />
        <Table
          rowKey="id" columns={columns} dataSource={data} loading={loading}
          locale={{ emptyText: "Không có môn học phù hợp" }}
          pagination={{
            current: query.page, pageSize: query.pageSize, total,
            showSizeChanger: true, showTotal: (t) => `Tổng ${t} môn học`,
          }}
          onChange={(p) => setQuery((q) => ({ ...q, page: p.current, pageSize: p.pageSize }))}
        />
      </Card>

      <FormModal
        open={modal.open} record={modal.record} title="môn học" endpoint="/courses" width={560}
        defaults={{ credits: 3 }}
        onClose={() => setModal({ open: false, record: null })}
        onSaved={() => { setModal({ open: false, record: null }); fetchData(); }}
      >
        <div className="grid grid-cols-[160px_1fr] gap-x-4">
          <Form.Item name="code" label="Mã môn" rules={[{ required: true, message: "Nhập mã môn" }]}>
            <Input placeholder="IT3090" />
          </Form.Item>
          <Form.Item name="name" label="Tên môn học" rules={[{ required: true, message: "Nhập tên môn" }]}>
            <Input placeholder="Công nghệ web" />
          </Form.Item>
        </div>
        <Form.Item name="credits" label="Số tín chỉ" rules={[{ required: true, message: "Nhập số tín chỉ" }]}>
          <InputNumber min={1} max={15} precision={0} className="w-full" />
        </Form.Item>
        <Form.Item name="description" label="Mô tả">
          <Input.TextArea rows={3} />
        </Form.Item>
      </FormModal>

      <ImportModal
        open={importing}
        title="môn học"
        endpoint="/courses"
        templateFile="mau-nhap-mon-hoc.xlsx"
        onClose={() => setImporting(false)}
        onDone={fetchData}
        />
    </>
  );
}