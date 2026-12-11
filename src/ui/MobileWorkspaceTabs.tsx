export default function MobileWorkspaceTabs<T extends string>({
  items,
  activeView,
  onChange,
}: {
  items: ReadonlyArray<{ id: T; label: string }>;
  activeView: T;
  onChange: (view: T) => void;
}) {
  return (
    <div className="mobile-workspace-tabs" aria-label="Preview views">
      {items.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          aria-controls={`view-${id}`}
          aria-pressed={activeView === id}
          onClick={() => onChange(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
