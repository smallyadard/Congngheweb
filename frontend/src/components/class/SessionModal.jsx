import { useState } from "react";
import { App, DatePicker, Form, Input, InputNumber, Modal, Radio } from "antd";
import dayjs from "dayjs";
import api from "../../api";
import ClassSelect from "../ClassSelect";
import { errMsg, slotText } from "../../utils";

export default function SessionModal({ open, cls, onClose, onSaved }) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);

  const disabledDate = (d) => {
    if (d.isBefore(dayjs(), "day")) return true;
    if (!cls) return false;
    if (d.isBefore(cls.semester.startDate.slice(0, 10), "day")) return true;
    if (d.isAfter(cls.semester.endDate.slice(0, 10), "day")) return true;
    if (form.getFieldValue("type") === "CANCEL") {
      const dow = d.day() === 0 ? 8 : d.day() + 1;
      return !cls.slots.some((s) => s.dayOfWeek === dow);
    }
    return false;
  };

  const onFinish = async (v) => {
    const body = { type: v.type, date: v.date.format("YYYY-MM-DD"), note: v.note || null };
    if (v.type === "MAKEUP")
      Object.assign(body, { startPeriod: v.startPeriod, endPeriod: v.endPeriod, room: v.room || null });
    setSaving(true);
    try {
      await api.post(`/classes/${cls?.id ?? v.classId}/sessions`, body);
      message.success(v.type === "CANCEL" ? "Đã báo nghỉ và gửi thông báo" : "Đã báo bù và gửi thông báo");
      onSaved();
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Báo nghỉ / báo bù"
      open={open}
      onCancel={onClose}
      onOk={() => form.submit()}
      okText="Lưu và gửi thông báo"
      cancelText="Hủy"
      confirmLoading={saving}
      width={560}
      destroyOnHidden
      afterClose={() => form.resetFields()}
    >
      <Form
        form={form} layout="vertical" requiredMark={false} preserve={false}
        initialValues={{ type: "CANCEL" }} onFinish={onFinish} className="mt-4"
      >
        {cls ? (
          <div className="mb-4 p-3 rounded-md bg-gray-50 text-sm">
            <div className="font-medium">{cls.code} - {cls.course.name}</div>
            {cls.slots.map((s) => <div key={s.id} className="text-gray-500">{slotText(s)}</div>)}
          </div>
        ) : (
          <Form.Item name="classId" label="Lớp" rules={[{ required: true, message: "Chọn lớp" }]}>
            <ClassSelect />
          </Form.Item>
        )}

        <Form.Item name="type" label="Loại">
          <Radio.Group
            optionType="button" buttonStyle="solid"
            options={[{ value: "CANCEL", label: "Báo nghỉ" }, { value: "MAKEUP", label: "Báo bù" }]}
          />
        </Form.Item>

        <Form.Item noStyle shouldUpdate={(p, c) => p.type !== c.type}>
          {({ getFieldValue }) => {
            const makeup = getFieldValue("type") === "MAKEUP";
            return (
              <>
                <Form.Item
                  name="date" label="Ngày"
                  extra={!makeup && cls ? "Chỉ chọn được những ngày lớp có lịch học trong học kỳ." : null}
                  rules={[{ required: true, message: "Chọn ngày" }]}
                >
                  <DatePicker format="DD/MM/YYYY" className="w-full" disabledDate={disabledDate} />
                </Form.Item>

                {makeup && (
                  <div className="grid grid-cols-3 gap-x-4">
                    <Form.Item name="startPeriod" label="Từ tiết" rules={[{ required: true, message: "Nhập tiết" }]}>
                      <InputNumber min={1} max={12} precision={0} className="w-full" />
                    </Form.Item>
                    <Form.Item
                      name="endPeriod" label="Đến tiết" dependencies={["startPeriod"]}
                      rules={[
                        { required: true, message: "Nhập tiết" },
                        ({ getFieldValue: get }) => ({
                          validator: (_, v) =>
                            v == null || get("startPeriod") == null || v >= get("startPeriod")
                              ? Promise.resolve()
                              : Promise.reject(new Error("Phải từ tiết bắt đầu trở đi")),
                        }),
                      ]}
                    >
                      <InputNumber min={1} max={12} precision={0} className="w-full" />
                    </Form.Item>
                    <Form.Item name="room" label="Phòng học">
                      <Input maxLength={50} />
                    </Form.Item>
                  </div>
                )}
              </>
            );
          }}
        </Form.Item>

        <Form.Item name="note" label="Ghi chú">
          <Input.TextArea rows={3} maxLength={500} placeholder="Lý do nghỉ hoặc thông tin thêm cho sinh viên" />
        </Form.Item>
      </Form>
    </Modal>
  );
}