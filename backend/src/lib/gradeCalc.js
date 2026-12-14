// Điểm từ mức này trở lên là đạt (thang 10). Đổi theo quy chế của trường.
export const PASS_SCORE = 4;

export const round2 = (n) => Math.round(n * 100) / 100;
export const isFullWeight = (total) => Math.abs(total - 100) < 0.005;

// Điểm tổng kết của một sinh viên. scoreOf(componentId) trả về điểm hoặc undefined/null nếu chưa có.
// complete = đủ điểm mọi cột và tổng trọng số đúng 100%. Chưa complete thì total chỉ là điểm tạm tính.
export function summarize(components, scoreOf) {
  let weighted = 0, gradedWeight = 0, totalWeight = 0, graded = 0;
  for (const c of components) {
    totalWeight += c.weight;
    const s = scoreOf(c.id);
    if (s != null) {
      weighted += s * c.weight;
      gradedWeight += c.weight;
      graded++;
    }
  }
  return {
    total: gradedWeight > 0 ? round2(weighted / gradedWeight) : null,
    complete: components.length > 0 && graded === components.length && isFullWeight(totalWeight),
    graded,
  };
}

const BUCKETS = [
  { label: "Dưới 4", min: 0, max: 4 },
  { label: "4 - 5", min: 4, max: 5 },
  { label: "5 - 6", min: 5, max: 6 },
  { label: "6 - 7", min: 6, max: 7 },
  { label: "7 - 8", min: 7, max: 8 },
  { label: "8 - 9", min: 8, max: 9 },
  { label: "9 - 10", min: 9, max: 10.01 },
];

// Thống kê cả lớp. students: [{ scores, total, complete }]
export function classStats(components, students) {
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const finals = students.filter((s) => s.complete).map((s) => s.total);
  const totalWeight = round2(sum(components.map((c) => c.weight)));
  return {
    students: students.length,
    complete: finals.length,
    average: finals.length ? round2(sum(finals) / finals.length) : null,
    highest: finals.length ? Math.max(...finals) : null,
    lowest: finals.length ? Math.min(...finals) : null,
    passed: finals.filter((x) => x >= PASS_SCORE).length,
    passScore: PASS_SCORE,
    totalWeight,
    weightOk: isFullWeight(totalWeight),
    buckets: BUCKETS.map((b) => ({
      label: b.label,
      count: finals.filter((x) => x >= b.min && x < b.max).length,
      fail: b.max <= PASS_SCORE,
    })),
    components: components.map((c) => {
      const vals = students.map((s) => s.scores[c.id]).filter((v) => v != null);
      return { id: c.id, graded: vals.length, average: vals.length ? round2(sum(vals) / vals.length) : null };
    }),
  };
}