import type { ReactNode } from "react";
export default function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}><h2 style={{ fontSize: 17 }}>{title}</h2>{children}</div>
    </div>
  );
}
