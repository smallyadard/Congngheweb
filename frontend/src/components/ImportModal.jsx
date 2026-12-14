import { useState } from "react";
import { Alert, App, Button, Modal, Table, Upload } from "antd";
import { DownloadOutlined, InboxOutlined } from "@ant-design/icons";
import api from "../api";
import { errMsg } from "../utils";

export default function ImportModal({ open, title, endpoint, templateFile, onClose, onDone }) {
  const { message } = App.useApp();
  const [fileList, setFileList] = useState([]);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);

  const close = () => {
    if (result?.imported) onDone();
    onClose();
  };

  const downloadTemplate = async () => {
    try {
      const res = await api.get(`${endpoint}/import-template`, { responseType: "blob" });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement("a");
      a.href = url;
      a.download = templateFile;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      message.error("Không tải được file mẫu");
    }
  };

  const submit = async () => {
    const form = new FormData();
    form.append("file", fileList[0].originFileObj);
    setLoading(true);
    try {
      const res = await api.post(`${endpoint}/import`, form);
      setResult(res.data);
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  };

  const alertType = !result ? null
    : result.imported > 0 && result.failed === 0 ? "success"
    : result.imported > 0 ? "warning" : "error";

  return (
    <Modal
      title={`Nhập ${title} từ Excel`}
      open={open}
      onCancel={close}
      width={640}
      destroyOnHidden
      afterClose={() => { setFileList([]); setResult(null); }}
      footer={
        result ? (
          <Button type="primary" onClick={close}>Đóng</Button>
        ) : (
          <>
            <Button onClick={close}>Hủy</Button>
            <Button type="primary" disabled={!fileList.length} loading={loading} onClick={submit}>
              Nhập dữ liệu
            </Button>
          </>
        )
      }
    >
      {!result ? (
        <div className="mt-4 space-y-4">
          <div className="flex items-center justify-between gap-3 p-3 rounded-md bg-gray-50">
            <span className="text-gray-600">Dùng đúng file mẫu để tránh sai cột.</span>
            <Button icon={<DownloadOutlined />} onClick={downloadTemplate}>Tải file mẫu</Button>
          </div>
          <Upload.Dragger
            accept=".xlsx"
            maxCount={1}
            fileList={fileList}
            beforeUpload={() => false}
            onChange={({ fileList: fl }) => setFileList(fl.slice(-1))}
          >
            <p className="text-3xl text-teal-700"><InboxOutlined /></p>
            <p className="font-medium">Kéo file vào đây hoặc bấm để chọn</p>
            <p className="text-gray-400">Chỉ nhận file .xlsx, tối đa 5MB và 1000 dòng</p>
          </Upload.Dragger>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          <Alert
            showIcon
            type={alertType}
            message={
              `Đã nhập ${result.imported} dòng` +
              (result.failed ? `, ${result.failed} dòng lỗi chưa được nhập` : "")
            }
            description={result.failed ? "Sửa các dòng lỗi trong file rồi tải lên lại, những dòng đã nhập sẽ báo trùng." : null}
          />
          {result.failed > 0 && (
            <Table
              size="small"
              rowKey="row"
              dataSource={result.errors}
              pagination={false}
              scroll={{ y: 260 }}
              columns={[
                { title: "Dòng", dataIndex: "row", width: 80 },
                { title: "Lỗi", dataIndex: "message" },
              ]}
            />
          )}
        </div>
      )}
    </Modal>
  );
}