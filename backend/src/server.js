import "dotenv/config";
import express from "express";
import cors from "cors";
import authRoutes from "./routes/auth.js";
import userRoutes from "./routes/users.js";
import facultyRoutes from "./routes/faculties.js";
import trainingSystemRoutes from "./routes/trainingSystems.js";
import courseRoutes from "./routes/courses.js";
import semesterRoutes from "./routes/semesters.js";
import classRoutes from "./routes/classes.js";
import enrollmentRoutes from "./routes/enrollments.js";
import { UPLOAD_DIR } from "./lib/paths.js";
import postRoutes from "./routes/posts.js";
import sessionRoutes from "./routes/sessions.js";
import notificationRoutes from "./routes/notifications.js";
import studentRoutes from "./routes/students.js";
import gradeRoutes from "./routes/grades.js";
import transcriptRoutes from "./routes/transcript.js";
import { HttpError } from "./lib/http.js";
import documentRoutes from "./routes/documents.js";
import profileRoutes from "./routes/profile.js";
import profileFieldRoutes from "./routes/profileFields.js";
import dashboardRoutes from "./routes/dashboard.js";

const app = express();
app.use(cors({ origin: "http://localhost:5173" }));
app.use(express.json());
app.use("/api/auth", authRoutes);
app.use("/api/enrollments", enrollmentRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/faculties", facultyRoutes);
app.use("/api/training-systems", trainingSystemRoutes);
app.use("/api/courses", courseRoutes);
app.use("/api/semesters", semesterRoutes);
app.use("/uploads", express.static(UPLOAD_DIR, {
  setHeaders: (res) => res.setHeader("X-Content-Type-Options", "nosniff"),
}));
app.use("/api/classes/:classId/posts", postRoutes);
app.use("/api/classes/:classId/sessions", sessionRoutes);
app.use("/api/classes/:classId/students", studentRoutes);
app.use("/api/classes/:classId/documents", documentRoutes);
app.use("/api/classes/:classId", gradeRoutes);
app.use("/api/transcript", transcriptRoutes);   
app.use("/api/notifications", notificationRoutes);
app.use("/api/classes/:classId/posts", postRoutes);
app.use("/api/classes", classRoutes);
app.use("/api/profile", profileRoutes);
app.use("/api/profile-fields", profileFieldRoutes);
app.use("/api/dashboard", dashboardRoutes);

app.use((err, req, res, next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ message: err.message });
  if (err.type === "entity.parse.failed")
    return res.status(400).json({ message: "Dữ liệu gửi lên không hợp lệ" });
  console.error(err);
  res.status(500).json({ message: "Lỗi máy chủ, vui lòng thử lại" });
});
app.listen(process.env.PORT, () =>
  console.log(`API chạy tại http://localhost:${process.env.PORT}`)
);