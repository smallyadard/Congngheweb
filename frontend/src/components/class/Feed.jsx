import { useCallback, useEffect, useState } from "react";
import {
  App, Avatar, Button, Card, Dropdown, Empty, Image, Input, Modal, Spin, Tag, Tooltip, Upload,
} from "antd";
import {
  CloseOutlined, DeleteOutlined, EditOutlined, MoreOutlined, PictureOutlined,
} from "@ant-design/icons";
import dayjs from "dayjs";
import api from "../../api.js";
import { roleLabel } from "../../config/menus.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { errMsg, fileUrl, timeText } from "../../utils.js";

const MAX_IMAGES = 5;
const MAX_SIZE = 5 * 1024 * 1024;

/* ---------- Chọn ảnh ---------- */
function ImagePicker({ files, setFiles, max }) {
  const { message } = App.useApp();
  return (
    <Upload
      listType="picture-card"
      accept="image/jpeg,image/png,image/webp,image/gif"
      multiple
      fileList={files}
      beforeUpload={(file) => {
        if (file.size > MAX_SIZE) {
          message.error(`${file.name} vượt quá 5MB`);
          return Upload.LIST_IGNORE;
        }
        return false;
      }}
      onChange={({ fileList }) => {
        if (fileList.length > max) message.warning(`Chỉ chọn tối đa ${max} ảnh`);
        setFiles(fileList.slice(0, max));
      }}
    >
      {files.length < max && (
        <div>
          <PictureOutlined />
          <div className="mt-1 text-xs">Thêm ảnh</div>
        </div>
      )}
    </Upload>
  );
}

/* ---------- Khung đăng bài ---------- */
function Composer({ classId, onCreated }) {
  const { user } = useAuth();
  const { message } = App.useApp();
  const [content, setContent] = useState("");
  const [files, setFiles] = useState([]);
  const [showImages, setShowImages] = useState(false);
  const [posting, setPosting] = useState(false);

  const canSubmit = content.trim() || files.length;

  const submit = async () => {
    const form = new FormData();
    form.append("content", content);
    files.forEach((f) => form.append("images", f.originFileObj));
    setPosting(true);
    try {
      const res = await api.post(`/classes/${classId}/posts`, form);
      onCreated(res.data);
      setContent("");
      setFiles([]);
      setShowImages(false);
      message.success("Đã đăng bài và gửi thông báo đến sinh viên");
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setPosting(false);
    }
  };

  return (
    <Card className="mb-4">
      <div className="flex gap-3">
        <Avatar size={40} src={user.avatar} style={{ background: "#0F766E", flexShrink: 0 }}>
          {user.fullName?.charAt(0)}
        </Avatar>
        <div className="flex-1 min-w-0">
          <Input.TextArea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            autoSize={{ minRows: 2, maxRows: 8 }}
            maxLength={5000}
            placeholder="Thông báo điều gì đó cho lớp học"
          />
          {(showImages || files.length > 0) && (
            <div className="mt-3">
              <ImagePicker files={files} setFiles={setFiles} max={MAX_IMAGES} />
            </div>
          )}
          <div className="flex justify-between mt-3">
            <Button icon={<PictureOutlined />} onClick={() => setShowImages((v) => !v)}>
              Ảnh
            </Button>
            <Button type="primary" disabled={!canSubmit} loading={posting} onClick={submit}>
              Đăng bài
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}

/* ---------- Sửa bài đăng ---------- */
function EditPostModal({ post, classId, onClose, onSaved }) {
  const { message } = App.useApp();
  const [content, setContent] = useState(post.content);
  const [kept, setKept] = useState(post.images);
  const [files, setFiles] = useState([]);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!content.trim() && !kept.length && !files.length) {
      message.error("Nhập nội dung hoặc giữ lại ít nhất một ảnh");
      return;
    }
    const form = new FormData();
    form.append("content", content);
    form.append("keepImages", JSON.stringify(kept));
    files.forEach((f) => form.append("images", f.originFileObj));
    setSaving(true);
    try {
      const res = await api.put(`/classes/${classId}/posts/${post.id}`, form);
      message.success("Đã lưu thay đổi");
      onSaved(res.data);
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open title="Sửa bài đăng" width={640}
      okText="Lưu thay đổi" cancelText="Hủy"
      confirmLoading={saving} onOk={save} onCancel={onClose}
    >
      <div className="mt-4 space-y-4">
        <Input.TextArea
          value={content} onChange={(e) => setContent(e.target.value)}
          autoSize={{ minRows: 3, maxRows: 10 }} maxLength={5000}
        />
        {kept.length > 0 && (
          <div className="flex flex-wrap gap-3">
            {kept.map((url) => (
              <div key={url} className="relative">
                <img src={fileUrl(url)} alt="" className="w-20 h-20 object-cover rounded-md border border-gray-200" />
                <Tooltip title="Bỏ ảnh này">
                  <Button
                    size="small" shape="circle" icon={<CloseOutlined />}
                    className="!absolute -top-2 -right-2"
                    onClick={() => setKept((k) => k.filter((u) => u !== url))}
                  />
                </Tooltip>
              </div>
            ))}
          </div>
        )}
        <ImagePicker files={files} setFiles={setFiles} max={MAX_IMAGES - kept.length} />
      </div>
    </Modal>
  );
}

/* ---------- Bình luận ---------- */
function Comments({ post, cls, me, manager, onPatch }) {
  const { message, modal } = App.useApp();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [editing, setEditing] = useState(null);

  const base = `/classes/${cls.id}/posts/${post.id}/comments`;
  const list = showAll ? post.comments : post.comments.slice(-3);
  const hidden = post.comments.length - list.length;

  const send = async () => {
    if (!text.trim()) return;
    setSending(true);
    try {
      const res = await api.post(base, { content: text });
      onPatch(post.id, (p) => ({ ...p, comments: [...p.comments, res.data] }));
      setText("");
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setSending(false);
    }
  };

  const saveEdit = async () => {
    try {
      const res = await api.put(`${base}/${editing.id}`, { content: editing.text });
      onPatch(post.id, (p) => ({
        ...p, comments: p.comments.map((c) => (c.id === res.data.id ? res.data : c)),
      }));
      setEditing(null);
    } catch (e) {
      message.error(errMsg(e));
    }
  };

  const remove = (c) =>
    modal.confirm({
      title: "Xóa bình luận này?",
      okText: "Xóa", cancelText: "Hủy", okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await api.delete(`${base}/${c.id}`);
          onPatch(post.id, (p) => ({ ...p, comments: p.comments.filter((x) => x.id !== c.id) }));
        } catch (e) {
          message.error(errMsg(e));
        }
      },
    });

  return (
    <div className="mt-4 pt-4 border-t border-gray-100 space-y-3">
      {hidden > 0 && (
        <Button type="link" size="small" className="!px-0" onClick={() => setShowAll(true)}>
          Xem tất cả {post.comments.length} bình luận
        </Button>
      )}

      {list.map((c) => (
        <div key={c.id} className="flex gap-2">
          <Avatar size={30} src={c.author.avatar} style={{ background: "#0F766E", flexShrink: 0 }}>
            {c.author.fullName.charAt(0)}
          </Avatar>
          <div className="min-w-0 flex-1">
            <div className="bg-gray-50 rounded-lg px-3 py-2">
              <div className="flex flex-wrap items-center gap-x-2 text-sm">
                <span className="font-medium">{c.author.fullName}</span>
                {c.author.role !== "STUDENT" && (
                  <Tag bordered={false} color={c.author.role === "ADMIN" ? "red" : "gold"} style={{ margin: 0 }}>
                    {roleLabel[c.author.role]}
                  </Tag>
                )}
                <Tooltip title={dayjs(c.createdAt).format("DD/MM/YYYY HH:mm")}>
                  <span className="text-xs text-gray-400">{timeText(c.createdAt)}</span>
                </Tooltip>
              </div>
              {editing?.id === c.id ? (
                <div className="mt-2 space-y-2">
                  <Input.TextArea
                    autoSize={{ minRows: 1, maxRows: 6 }} maxLength={2000} value={editing.text}
                    onChange={(e) => setEditing({ ...editing, text: e.target.value })}
                  />
                  <div className="flex gap-2">
                    <Button size="small" type="primary" disabled={!editing.text.trim()} onClick={saveEdit}>
                      Lưu thay đổi
                    </Button>
                    <Button size="small" onClick={() => setEditing(null)}>Hủy</Button>
                  </div>
                </div>
              ) : (
                <div className="whitespace-pre-wrap break-words text-sm mt-0.5">{c.content}</div>
              )}
            </div>
            {editing?.id !== c.id && (
              <div className="flex gap-3 text-xs mt-1 ml-1">
                {c.author.id === me.id && (
                  <a onClick={() => setEditing({ id: c.id, text: c.content })}>Sửa</a>
                )}
                {(c.author.id === me.id || manager) && (
                  <a className="!text-red-500" onClick={() => remove(c)}>Xóa</a>
                )}
              </div>
            )}
          </div>
        </div>
      ))}

      <div className="flex gap-2">
        <Input
          value={text} maxLength={2000} placeholder="Viết bình luận"
          onChange={(e) => setText(e.target.value)} onPressEnter={send}
        />
        <Button type="primary" disabled={!text.trim()} loading={sending} onClick={send}>Gửi</Button>
      </div>
    </div>
  );
}

/* ---------- Một bài đăng ---------- */
function PostCard({ post, cls, me, manager, onPatch, onRemove, onEdit }) {
  const { message, modal } = App.useApp();
  const isAuthor = post.author.id === me.id;

  const items = [];
  if (isAuthor) items.push({ key: "edit", icon: <EditOutlined />, label: "Sửa bài đăng" });
  if (isAuthor || manager)
    items.push({ key: "delete", icon: <DeleteOutlined />, label: "Xóa bài đăng", danger: true });

  const onMenu = ({ key }) => {
    if (key === "edit") onEdit(post);
    if (key === "delete")
      modal.confirm({
        title: "Xóa bài đăng này?",
        content: "Bình luận và ảnh đính kèm của bài đăng cũng sẽ bị xóa.",
        okText: "Xóa", cancelText: "Hủy", okButtonProps: { danger: true },
        onOk: async () => {
          try {
            await api.delete(`/classes/${cls.id}/posts/${post.id}`);
            onRemove(post.id);
            message.success("Đã xóa bài đăng");
          } catch (e) {
            message.error(errMsg(e));
          }
        },
      });
  };

  const single = post.images.length === 1;

  return (
    <Card>
      <div className="flex items-start gap-3">
        <Avatar size={40} src={post.author.avatar} style={{ background: "#0F766E", flexShrink: 0 }}>
          {post.author.fullName.charAt(0)}
        </Avatar>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2">
            <span className="font-semibold">{post.author.fullName}</span>
            {post.author.role !== "STUDENT" && (
              <Tag bordered={false} color={post.author.role === "ADMIN" ? "red" : "gold"} style={{ margin: 0 }}>
                {roleLabel[post.author.role]}
              </Tag>
            )}
          </div>
          <Tooltip title={dayjs(post.createdAt).format("DD/MM/YYYY HH:mm")}>
            <span className="text-xs text-gray-400">{timeText(post.createdAt)}</span>
          </Tooltip>
        </div>
        {items.length > 0 && (
          <Dropdown menu={{ items, onClick: onMenu }} trigger={["click"]} placement="bottomRight">
            <Button type="text" icon={<MoreOutlined />} aria-label="Tùy chọn bài đăng" />
          </Dropdown>
        )}
      </div>

      {post.content && (
        <div className="whitespace-pre-wrap break-words mt-3 leading-relaxed">{post.content}</div>
      )}

      {post.images.length > 0 && (
        <Image.PreviewGroup>
          <div className={`post-images grid gap-2 mt-3 ${single ? "grid-cols-1" : "grid-cols-2 sm:grid-cols-3"}`}>
            {post.images.map((url) => (
              <Image
                key={url} src={fileUrl(url)}
                style={{ width: "100%", height: single ? 320 : 160, objectFit: "cover", borderRadius: 6 }}
              />
            ))}
          </div>
        </Image.PreviewGroup>
      )}

      <Comments post={post} cls={cls} me={me} manager={manager} onPatch={onPatch} />
    </Card>
  );
}

/* ---------- Bảng tin ---------- */
export default function Feed({ cls }) {
  const { user } = useAuth();
  const { message } = App.useApp();
  const manager = user.role === "ADMIN" || (user.role === "TEACHER" && cls.teacherId === user.id);

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);

  const load = useCallback(async (p) => {
    setLoading(true);
    try {
      const res = await api.get(`/classes/${cls.id}/posts`, { params: { page: p, pageSize: 10 } });
      setItems((cur) => {
        const seen = new Set(cur.map((x) => x.id));
        return p === 1 ? res.data.items : [...cur, ...res.data.items.filter((x) => !seen.has(x.id))];
      });
      setTotal(res.data.total);
      setPage(p);
    } catch (e) {
      message.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [cls.id, message]);

  useEffect(() => { load(1); }, [load]);

  const patch = (id, fn) => setItems((list) => list.map((p) => (p.id === id ? fn(p) : p)));

  return (
    <div className="max-w-3xl">
      {manager && (
        <Composer
          classId={cls.id}
          onCreated={(post) => { setItems((l) => [post, ...l]); setTotal((t) => t + 1); }}
        />
      )}

      <div className="space-y-4">
        {items.map((post) => (
          <PostCard
            key={post.id} post={post} cls={cls} me={user} manager={manager}
            onPatch={patch}
            onEdit={setEditing}
            onRemove={(id) => { setItems((l) => l.filter((p) => p.id !== id)); setTotal((t) => t - 1); }}
          />
        ))}
      </div>

      {loading && <div className="py-10 text-center"><Spin /></div>}

      {!loading && items.length === 0 && (
        <Card>
          <Empty
            description={
              manager
                ? "Chưa có bài đăng nào. Hãy đăng thông báo đầu tiên cho lớp."
                : "Giáo viên chưa đăng bài nào trong lớp này"
            }
          />
        </Card>
      )}

      {!loading && items.length < total && (
        <div className="text-center mt-4">
          <Button onClick={() => load(page + 1)}>Xem bài cũ hơn</Button>
        </div>
      )}

      {editing && (
        <EditPostModal
          post={editing} classId={cls.id}
          onClose={() => setEditing(null)}
          onSaved={(updated) => { patch(updated.id, () => updated); setEditing(null); }}
        />
      )}
    </div>
  );
}