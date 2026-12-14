import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  App, Breadcrumb, Button, Card, Form, Input, Modal, Popconfirm,
  Progress, Result, Space, Table, Tooltip, Upload,
} from "antd";
import {
  DeleteOutlined, DownloadOutlined, EditOutlined, FileExcelOutlined, FileImageOutlined,
  FileOutlined, FilePdfOutlined, FilePptOutlined, FileTextOutlined, FileWordOutlined,
  FileZipOutlined, FolderAddOutlined, FolderFilled, InboxOutlined, UploadOutlined,
} from "@ant-design/icons";
import dayjs from "dayjs";
import api from "../../api";
import FormModal from "../FormModal";
import { useAuth } from "../../context/AuthContext";
import { baseOf, downloadFile, errMsg, extOf, formatSize } from "../../utils";

const MAX_FILES = 10;
const MAX_SIZE = 20 * 1024 * 1024;
const ACCEPT = ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.md,.csv,.zip,.rar,.7z,.png,.jpg,.jpeg,.gif,.webp";

const group = (Icon, color, exts) => exts.map((e) => [e, [Icon, color]]);
const FILE_ICONS = Object.fromEntries([
  ...group(FilePdfOutlined, "#DC2626", ["pdf"]),
  ...group(FileWordOutlined, "#2F6FDE", ["doc", "docx"]),
  ...group(FileExcelOutlined, "#16A34A", ["xls", "xlsx"]),
  ...group(FilePptOutlined, "#EA580C", ["ppt", "pptx"]),
  ...group(FileImageOutlined, "#7A55D6", ["png", "jpg", "jpeg", "gif", "webp"]),
  ...group(FileZipOutlined, "#D99A1E", ["zip", "rar", "7z"]),
  ...group(FileTextOutlined, "#6B7280", ["txt", "md", "csv"]),
]);

function FileIcon({ name }) {
  const [Icon, color] = FILE_ICONS[extOf(name).slice(1).toLowerCase()] ?? [FileOutlined, "#6B7280"];
  return <Icon style={{ color, fontSize: 20 }} />;
}

/* ---------- Tải tài liệu lên ---------- */
function UploadModal({ open, base, folderId, onClose, onDone }) {
  const { message } = App.useApp();
  const [fileList, setFileList] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [percent, setPercent] = useState(0);

  const submit = async () => {
    const form = new FormData();
    fileList.forEach((f) => form.append("files", f.originFileObj));
    if (folderId) form.append("folderId", String(folderId));
    setUploading(true);
    setPercent(0);
    try {
      const res = await api.post(`${base}/files`, form, {
        onUploadProgress: (e) => e.total && setPercent(Math.round((e.loaded * 100) / e.total)),
      });
      message.success(`Đã tải lên ${res.data.uploaded} tài liệu`);
      onDone();
      onClose();
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setUploading(false);
    }
  };

  return (
    <Modal
      title="Tải tài liệu lên" open={open} onCancel={uploading ? undefined : onClose}
      okText="Tải lên" cancelText="Hủy" onOk={submit}
      okButtonProps={{ disabled: !fileList.length }} confirmLoading={uploading}
      cancelButtonProps={{ disabled: uploading }} closable={!uploading} maskClosable={!uploading}
      width={560} destroyOnHidden afterClose={() => { setFileList([]); setPercent(0); }}
    >
      <div className="mt-4 space-y-3">
        <Upload.Dragger
          multiple accept={ACCEPT} fileList={fileList} disabled={uploading}
          beforeUpload={(file) => {
            if (file.size > MAX_SIZE) {
              message.error(`${file.name} vượt quá 20MB`);
              return Upload.LIST_IGNORE;
            }
            return false;
          }}
          onChange={({ fileList: fl }) => {
            if (fl.length > MAX_FILES) message.warning(`Chỉ chọn tối đa ${MAX_FILES} tệp mỗi lần`);
            setFileList(fl.slice(0, MAX_FILES));
          }}
        >
          <p className="text-3xl text-teal-700"><InboxOutlined /></p>
          <p className="font-medium">Kéo tệp vào đây hoặc bấm để chọn</p>
          <p className="text-gray-400 px-4">
            Tối đa {MAX_FILES} tệp mỗi lần, mỗi tệp tối đa 20MB. Hỗ trợ PDF, Word, Excel, PowerPoint, ảnh, văn bản và tệp nén.
          </p>
        </Upload.Dragger>
        {uploading && <Progress percent={percent} />}
      </div>
    </Modal>
  );
}

/* ---------- Tab Tài liệu ---------- */
export default function DocumentsTab({ cls }) {
  const { user } = useAuth();
  const { message } = App.useApp();
  const manager = user.role === "ADMIN" || (user.role === "TEACHER" && cls.teacherId === user.id);
  const base = `/classes/${cls.id}/documents`;

  const [params, setParams] = useSearchParams();
  const rawFolder = Number(params.get("folder"));
  const folderId = Number.isInteger(rawFolder) && rawFolder > 0 ? rawFolder : null;

  const [data, setData] = useState(null);
  const [missing, setMissing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [searchText, setSearchText] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(null);
  const [folderModal, setFolderModal] = useState({ open: false, record: null });
  const [renameModal, setRenameModal] = useState({ open: false, record: null });
  const [uploadOpen, setUploadOpen] = useState(false);

  const goFolder = (id) =>
    setParams((p) => {
      const next = new URLSearchParams(p);
      if (id) next.set("folder", String(id));
      else next.delete("folder");
      return next;
    });

  const openFolder = (id) => {
    setSearchText("");
    setSearch("");
    goFolder(id);
  };

  const fetchData = useCallback(async () => {
    setLoading(true);
    setMissing(false);
    try {
      const res = await api.get(base, {
        params: { folderId: folderId ?? undefined, search: search || undefined },
      });
      setData(res.data);
    } catch (e) {
      if (e.response?.status === 404 && folderId) setMissing(true);
      else message.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [base, folderId, search, message]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const run = async (fn) => {
    try {
      message.success((await fn()).data.message);
      fetchData();
    } catch (e) {
      message.error(errMsg(e));
    }
  };

  const download = async (key, url, filename) => {
    setBusy(key);
    try {
      await downloadFile(url, filename);
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setBusy(null);
    }
  };

  if (missing)
    return (
      <Card>
        <Result
          status="404" title="Thư mục không tồn tại" subTitle="Thư mục có thể đã bị xóa."
          extra={<Button type="primary" onClick={() => goFolder(null)}>Về thư mục gốc</Button>}
        />
      </Card>
    );

  const breadcrumb = data?.breadcrumb ?? [];
  const crumbs = search
    ? [{ title: "Kết quả tìm kiếm" }]
    : [
        { title: breadcrumb.length ? <a onClick={() => goFolder(null)}>Tài liệu</a> : "Tài liệu" },
        ...breadcrumb.map((b, i) => ({
          title: i === breadcrumb.length - 1 ? b.name : <a onClick={() => goFolder(b.id)}>{b.name}</a>,
        })),
      ];

  const rows = data
    ? [
        ...data.folders.map((f) => ({ ...f, kind: "folder", key: `f${f.id}` })),
        ...data.documents.map((d) => ({ ...d, kind: "file", key: `d${d.id}` })),
      ]
    : [];

  const columns = [
    {
      title: "Tên",
      render: (_, r) => (
        <div className="flex items-center gap-3 min-w-0">
          {r.kind === "folder"
            ? <FolderFilled style={{ color: "#D99A1E", fontSize: 20 }} />
            : <FileIcon name={r.name} />}
          <div className="min-w-0">
            {r.kind === "folder" ? (
              <a className="font-medium break-all" onClick={() => openFolder(r.id)}>{r.name}</a>
            ) : (
              <span className="break-all">{r.name}</span>
            )}
            {search && <div className="text-xs text-gray-400">{r.location}</div>}
          </div>
        </div>
      ),
    },
    {
      title: "Kích thước", width: 120, align: "right",
      render: (_, r) =>
        r.kind === "file" ? formatSize(r.size) : search ? "—" : `${r.itemCount} mục`,
    },
    {
      title: "Ngày tải lên", width: 160,
      render: (_, r) => (r.kind === "file" ? dayjs(r.createdAt).format("DD/MM/YYYY HH:mm") : "—"),
    },
    {
      title: "Thao tác", width: 140,
      render: (_, r) =>
        r.kind === "folder" ? (
          manager && (
            <Space size={4}>
              <Tooltip title="Đổi tên">
                <Button type="text" icon={<EditOutlined />} onClick={() => setFolderModal({ open: true, record: r })} />
              </Tooltip>
              <Popconfirm
                title="Xóa thư mục này?" description="Thư mục con và toàn bộ tài liệu bên trong cũng sẽ bị xóa."
                okText="Xóa" cancelText="Hủy" okButtonProps={{ danger: true }}
                onConfirm={() => run(() => api.delete(`${base}/folders/${r.id}`))}
              >
                <Tooltip title="Xóa"><Button type="text" danger icon={<DeleteOutlined />} /></Tooltip>
              </Popconfirm>
            </Space>
          )
        ) : (
          <Space size={4}>
            <Tooltip title="Tải xuống">
              <Button
                type="text" icon={<DownloadOutlined />} loading={busy === r.key}
                onClick={() => download(r.key, `${base}/files/${r.id}/download`, r.name)}
              />
            </Tooltip>
            {manager && (
              <>
                <Tooltip title="Đổi tên">
                  <Button type="text" icon={<EditOutlined />} onClick={() => setRenameModal({ open: true, record: r })} />
                </Tooltip>
                <Popconfirm
                  title="Xóa tài liệu này?" description={r.name}
                  okText="Xóa" cancelText="Hủy" okButtonProps={{ danger: true }}
                  onConfirm={() => run(() => api.delete(`${base}/files/${r.id}`))}
                >
                  <Tooltip title="Xóa"><Button type="text" danger icon={<DeleteOutlined />} /></Tooltip>
                </Popconfirm>
              </>
            )}
          </Space>
        ),
    },
  ];

  const emptyText = search
    ? "Không tìm thấy kết quả phù hợp"
    : manager
    ? "Thư mục trống. Hãy tải tài liệu lên hoặc tạo thư mục mới."
    : "Giáo viên chưa đăng tài liệu nào ở đây";

  return (
    <Card
      title={<Breadcrumb items={crumbs} />}
      extra={
        <Space wrap>
          <Button
            icon={<DownloadOutlined />} loading={busy === "all"} disabled={!data?.docCount}
            onClick={() => download("all", `${base}/download-all`, `${cls.code}-tai-lieu.zip`)}
          >
            Tải toàn bộ
          </Button>
          {manager && !search && (
            <>
              <Button icon={<FolderAddOutlined />} onClick={() => setFolderModal({ open: true, record: null })}>
                Thư mục mới
              </Button>
              <Button type="primary" icon={<UploadOutlined />} onClick={() => setUploadOpen(true)}>
                Tải tài liệu lên
              </Button>
            </>
          )}
        </Space>
      }
    >
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <Input.Search
          allowClear placeholder="Tìm tài liệu hoặc thư mục trong lớp" className="max-w-sm"
          value={searchText} onChange={(e) => setSearchText(e.target.value)}
          onSearch={(v) => setSearch(v.trim())}
        />
        {data && (
          <span className="text-sm text-gray-500">
            Cả lớp có {data.docCount} tài liệu, {formatSize(data.totalSize)}
          </span>
        )}
      </div>

      <Table
        rowKey="key" columns={columns} dataSource={rows} loading={loading}
        locale={{ emptyText }} scroll={{ x: 640 }}
        pagination={{ pageSize: 20, hideOnSinglePage: true, showSizeChanger: false }}
      />

      <FormModal
        open={folderModal.open} record={folderModal.record} title="thư mục" endpoint={`${base}/folders`}
        toBody={(v) => ({ name: v.name, parentId: folderId })}
        onClose={() => setFolderModal({ open: false, record: null })}
        onSaved={() => { setFolderModal({ open: false, record: null }); fetchData(); }}
      >
        <Form.Item name="name" label="Tên thư mục" rules={[{ required: true, message: "Nhập tên thư mục" }]}>
          <Input maxLength={100} placeholder="Bài giảng tuần 1" />
        </Form.Item>
      </FormModal>

      <FormModal
        open={renameModal.open} record={renameModal.record} title="tài liệu" endpoint={`${base}/files`}
        toForm={(r) => ({ name: baseOf(r.name) })}
        onClose={() => setRenameModal({ open: false, record: null })}
        onSaved={() => { setRenameModal({ open: false, record: null }); fetchData(); }}
      >
        <Form.Item
          name="name" label="Tên tài liệu" extra="Phần mở rộng của tệp được giữ nguyên."
          rules={[{ required: true, message: "Nhập tên tài liệu" }]}
        >
          <Input maxLength={100} addonAfter={extOf(renameModal.record?.name ?? "")} />
        </Form.Item>
      </FormModal>

      <UploadModal
        open={uploadOpen} base={base} folderId={folderId}
        onClose={() => setUploadOpen(false)} onDone={fetchData}
      />
    </Card>
  );
}