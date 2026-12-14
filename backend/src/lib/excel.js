import ExcelJS from "exceljs";

// Chuẩn hóa giá trị ô: ô công thức, hyperlink, rich text đều về chuỗi; ô ngày giữ nguyên Date
export function cellValue(v) {
  if (v == null) return "";
  if (v instanceof Date) return v;
  if (typeof v === "object") {
    if (v.richText) return v.richText.map((t) => t.text).join("").trim();
    if (v.text != null) return String(v.text).trim();
    if (v.result != null) return cellValue(v.result);
    return "";
  }
  return String(v).trim();
}

// Đọc trang tính đầu tiên, bỏ dòng tiêu đề và dòng trống
export async function readSheet(buffer, colCount) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  if (!ws) throw new Error("Không có trang tính");
  const rows = [];
  ws.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const values = Array.from({ length: colCount }, (_, i) => cellValue(row.getCell(i + 1).value));
    if (values.every((v) => v === "")) return;
    rows.push({ rowNumber, values });
  });
  return rows;
}

// Trả về file mẫu: trang "Dữ liệu" (chỉ có tiêu đề) và trang "Hướng dẫn"
export async function sendTemplate(res, { filename, headers, widths, guide }) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Dữ liệu");
  ws.columns = headers.map((h, i) => ({ header: h, width: widths?.[i] ?? 20, style: { numFmt: "@" } }));
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F766E" } };
  ws.views = [{ state: "frozen", ySplit: 1 }];

  const g = wb.addWorksheet("Hướng dẫn");
  g.columns = [{ width: 24 }, { width: 80 }];
  guide.forEach((r) => g.addRow(r));
  g.getRow(1).font = { bold: true };

  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  await wb.xlsx.write(res);
  res.end();
}