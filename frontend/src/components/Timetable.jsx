import { useMemo } from "react";
import { Tooltip } from "antd";
import { dayLabel } from "../utils";

const ROW = 44;      // chiều cao mỗi tiết (px)
const PERIODS = 12;
const HEADER = 40;

const PALETTE = [
  { bg: "#E3F2EF", bar: "#0F766E", text: "#0A4A45" },
  { bg: "#FDF1D8", bar: "#D99A1E", text: "#6B4A06" },
  { bg: "#E3EEFB", bar: "#2F6FDE", text: "#173E80" },
  { bg: "#EDE7FA", bar: "#7A55D6", text: "#43297F" },
  { bg: "#FBE5EA", bar: "#D6456A", text: "#7A1F38" },
  { bg: "#EAF3DA", bar: "#6A9A1F", text: "#3A5710" },
];
const CONFLICT = { bg: "#FEF2F2", bar: "#DC2626", text: "#7F1D1D" };

// Chia các buổi học trong một ngày thành các làn để buổi trùng giờ nằm cạnh nhau
function layoutDay(items) {
  const sorted = [...items].sort((a, b) => a.start - b.start || a.end - b.end);
  const clusters = [];
  let cur = null;
  for (const it of sorted) {
    if (cur && it.start <= cur.end) {
      cur.items.push(it);
      cur.end = Math.max(cur.end, it.end);
    } else {
      cur = { items: [it], end: it.end };
      clusters.push(cur);
    }
  }
  for (const c of clusters) {
    const laneEnds = [];
    for (const it of c.items) {
      let lane = laneEnds.findIndex((e) => e < it.start);
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(it.end);
      } else laneEnds[lane] = it.end;
      it.lane = lane;
    }
    for (const it of c.items) {
      it.lanes = laneEnds.length;
      it.conflict = c.items.some((o) => o !== it && o.start <= it.end && it.start <= o.end);
    }
  }
  return sorted;
}

export default function Timetable({ classes, showTeacher = false }) {
  const colorOf = useMemo(() => {
    const ids = [...new Set(classes.map((c) => c.id))].sort((a, b) => a - b);
    return new Map(ids.map((id, i) => [id, PALETTE[i % PALETTE.length]]));
  }, [classes]);

  const days = useMemo(
    () =>
      classes.some((c) => c.slots.some((s) => s.dayOfWeek === 8))
        ? [2, 3, 4, 5, 6, 7, 8]
        : [2, 3, 4, 5, 6, 7],
    [classes]
  );

  const byDay = useMemo(() => {
    const map = new Map(days.map((d) => [d, []]));
    for (const c of classes)
      for (const s of c.slots)
        map.get(s.dayOfWeek)?.push({ cls: c, slot: s, start: s.startPeriod, end: s.endPeriod });
    for (const [d, items] of map) map.set(d, layoutDay(items));
    return map;
  }, [classes, days]);

  return (
    <div className="overflow-x-auto">
      <div
        className="grid min-w-[640px]"
        style={{ gridTemplateColumns: `52px repeat(${days.length}, minmax(96px, 1fr))` }}
      >
        <div style={{ height: HEADER }} />
        {days.map((d) => (
          <div
            key={d}
            className="flex items-center justify-center font-medium text-sm border-b border-gray-200"
            style={{ height: HEADER }}
          >
            {dayLabel(d)}
          </div>
        ))}

        <div>
          {Array.from({ length: PERIODS }, (_, i) => (
            <div key={i} className="text-xs text-gray-400 text-right pr-2 pt-1" style={{ height: ROW }}>
              Tiết {i + 1}
            </div>
          ))}
        </div>

        {days.map((d) => (
          <div
            key={d}
            className="relative border-l border-gray-200"
            style={{
              height: ROW * PERIODS,
              backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${ROW - 1}px, #EEF1F2 ${ROW - 1}px, #EEF1F2 ${ROW}px)`,
            }}
          >
            {byDay.get(d).map((it) => {
              const c = it.conflict ? CONFLICT : colorOf.get(it.cls.id);
              const width = 100 / it.lanes;
              return (
                <Tooltip
                  key={`${it.cls.id}-${it.slot.id}`}
                  title={
                    <div>
                      <div className="font-medium">{it.cls.course.name}</div>
                      <div>Lớp {it.cls.code}</div>
                      <div>Tiết {it.start}-{it.end}{it.slot.room ? `, phòng ${it.slot.room}` : ""}</div>
                      <div>Giáo viên: {it.cls.teacher.fullName}</div>
                      {it.conflict && <div>Trùng giờ với lớp khác</div>}
                    </div>
                  }
                >
                  <div
                    className="absolute rounded-md overflow-hidden px-2 py-1 text-xs leading-snug cursor-default"
                    style={{
                      top: (it.start - 1) * ROW + 2,
                      height: (it.end - it.start + 1) * ROW - 4,
                      left: `calc(${it.lane * width}% + 2px)`,
                      width: `calc(${width}% - 4px)`,
                      background: c.bg,
                      color: c.text,
                      borderLeft: `3px solid ${c.bar}`,
                    }}
                  >
                    <div className="font-semibold truncate">{it.cls.course.name}</div>
                    <div className="truncate">{it.cls.code}</div>
                    {it.slot.room && <div className="truncate">Phòng {it.slot.room}</div>}
                    {showTeacher && <div className="truncate">{it.cls.teacher.fullName}</div>}
                    {it.conflict && <div className="font-semibold">Trùng giờ</div>}
                  </div>
                </Tooltip>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}