import type { ReactNode } from "react";
export default function Callout({ children, tone }: { children: ReactNode; tone?: "amber" }) {
  return <div className={`callout ${tone ?? ""}`}>{children}</div>;
}
