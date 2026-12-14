export const badRequest = (res, parsed) =>
  res.status(400).json({ message: parsed.error.issues[0].message });

export function handleDbError(err, res, msgs = {}) {
  if (err.code === "P2002")
    return res.status(409).json({ message: msgs.duplicate || "Dữ liệu đã tồn tại" });
  if (err.code === "P2025")
    return res.status(404).json({ message: "Không tìm thấy dữ liệu" });
  if (err.code === "P2003")
    return res.status(409).json({ message: msgs.inUse || "Dữ liệu đang được sử dụng" });
  throw err;
}

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}