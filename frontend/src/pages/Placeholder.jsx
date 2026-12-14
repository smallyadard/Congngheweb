// src/pages/Placeholder.jsx
import { Card, Empty } from "antd";
import PageHeader from "../components/PageHeader";

export default function Placeholder({ title }) {
  return (
    <>
      <PageHeader title={title} />
      <Card>
        <Empty description="Chức năng này đang được xây dựng" />
      </Card>
    </>
  );
}