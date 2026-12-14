import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Tooltip } from "antd";
import { BellOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import api from "../api";

export default function NotificationBell({ to }) {
  const navigate = useNavigate();
  const [count, setCount] = useState(0);

  const load = useCallback(() => {
    api.get("/notifications/unread-count").then((r) => setCount(r.data.count)).catch(() => {});
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 60000);
    window.addEventListener("focus", load);
    window.addEventListener("notifications:changed", load);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", load);
      window.removeEventListener("notifications:changed", load);
    };
  }, [load]);

  return (
    <Tooltip title="Thông báo">
      <Badge count={count} size="small" overflowCount={99}>
        <Button
          type="text" shape="circle" icon={<BellOutlined style={{ fontSize: 18 }} />}
          aria-label={count ? `Thông báo, ${count} chưa đọc` : "Thông báo"}
          onClick={() => navigate(to)}
        />
      </Badge>
    </Tooltip>
  );
}