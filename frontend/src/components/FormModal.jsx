import { useState } from "react";
import { App, Form, Modal } from "antd";
import api from "../api";
import { errMsg } from "../utils";

export default function FormModal({
  open, record, title, endpoint, defaults, width = 480,
  toForm = (r) => r, toBody = (v) => v,
  onClose, onSaved, children,
}) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  const isEdit = Boolean(record);

  const onFinish = async (values) => {
    setSaving(true);
    try {
      const body = toBody(values);
      if (isEdit) await api.put(`${endpoint}/${record.id}`, body);
      else await api.post(endpoint, body);
      message.success(isEdit ? "Đã lưu thay đổi" : `Đã thêm ${title}`);
      onSaved();
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={`${isEdit ? "Sửa" : "Thêm"} ${title}`}
      open={open}
      onCancel={onClose}
      onOk={() => form.submit()}
      okText={isEdit ? "Lưu thay đổi" : `Thêm ${title}`}
      cancelText="Hủy"
      confirmLoading={saving}
      width={width}
      destroyOnHidden
      afterClose={() => form.resetFields()}
    >
      <Form
        form={form}
        layout="vertical"
        requiredMark={false}
        preserve={false}
        initialValues={record ? toForm(record) : defaults ?? {}}
        onFinish={onFinish}
        className="mt-4"
      >
        {children}
      </Form>
    </Modal>
  );
}