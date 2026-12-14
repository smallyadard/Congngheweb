import { useCallback, useEffect, useRef, useState } from "react";
import { Select } from "antd";
import api from "../api";

export default function ClassSelect({ value, onChange, placeholder = "Tìm và chọn lớp" }) {
  const [options, setOptions] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(false);
  const timer = useRef();

  const load = useCallback(async (search = "") => {
    setLoading(true);
    try {
      const res = await api.get("/classes", { params: { search, pageSize: 20 } });
      setOptions(res.data.items.map((c) => ({ value: c.id, label: `${c.code} - ${c.course.name}` })));
    } catch {
      setOptions([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Giữ lại lớp đang chọn dù kết quả tìm kiếm mới không còn chứa nó
  const merged =
    selected && !options.some((o) => o.value === selected.value) ? [selected, ...options] : options;

  return (
    <Select
      showSearch allowClear
      value={value}
      placeholder={placeholder}
      filterOption={false}
      loading={loading}
      options={merged}
      notFoundContent="Không tìm thấy lớp"
      onSearch={(v) => {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => load(v), 300);
      }}
      onChange={(v, opt) => {
        setSelected(opt ?? null);
        onChange?.(v);
      }}
    />
  );
}