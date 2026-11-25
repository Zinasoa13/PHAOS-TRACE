export default function KpiCard({ label, value, tone, note }: { label: string; value: string | number; tone?: "orange" | "blue" | "green" | "red"; note?: string }) {
  return (
    <div className={`card kpi ${tone ?? ""}`}>
      <div className="l">{label}</div><div className="v">{value}</div>
      {note && <div style={{ fontSize: 10, color: "var(--muted)", marginTop: 4 }}>{note}</div>}
    </div>
  );
}
