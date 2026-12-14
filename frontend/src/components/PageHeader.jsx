// src/components/PageHeader.jsx
export default function PageHeader({ title, description, extra }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
      <div>
        <h1 className="text-xl font-semibold m-0">{title}</h1>
        {description && <p className="text-gray-500 mt-1 mb-0">{description}</p>}
      </div>
      <div className="flex gap-2">{extra}</div>
    </div>
  );
}