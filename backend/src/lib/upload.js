import multer from "multer";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) =>
    /\.xlsx$/i.test(file.originalname) ? cb(null, true) : cb(new Error("Chỉ nhận file .xlsx")),
}).single("file");

export const uploadExcel = (req, res, next) =>
  upload(req, res, (err) => {
    if (err)
      return res.status(400).json({
        message: err.code === "LIMIT_FILE_SIZE" ? "File vượt quá 5MB" : err.message,
      });
    if (!req.file) return res.status(400).json({ message: "Chưa chọn file" });
    next();
  });