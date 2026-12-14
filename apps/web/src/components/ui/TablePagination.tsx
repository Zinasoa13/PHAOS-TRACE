import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";

interface TablePaginationProps {
  page: number;
  pageCount: number;
  total: number;
  debut: number;
  fin: number;
  onPageChange: (page: number) => void;
  /** Nom des éléments, pour l'étiquette accessible (ex. « ménages »). */
  libelle?: string;
}

/** Navigation par tranches sous un tableau : première / précédente / suivante / dernière. */
export default function TablePagination({
  page,
  pageCount,
  total,
  debut,
  fin,
  onPageChange,
  libelle = "lignes",
}: TablePaginationProps) {
  if (total === 0 || pageCount <= 1) return null;

  return (
    <nav className="pagination" aria-label={`Pagination des ${libelle}`}>
      <span className="pagination__range" aria-live="polite">
        <strong>{debut}–{fin}</strong> sur {total}
      </span>
      <div className="pagination__controls">
        <button type="button" className="pagination__btn" onClick={() => onPageChange(1)} disabled={page === 1} aria-label="Première page" title="Première page">
          <ChevronsLeft size={16} aria-hidden="true" />
        </button>
        <button type="button" className="pagination__btn" onClick={() => onPageChange(page - 1)} disabled={page === 1} aria-label="Page précédente" title="Page précédente">
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        <span className="pagination__page">Page {page} / {pageCount}</span>
        <button type="button" className="pagination__btn" onClick={() => onPageChange(page + 1)} disabled={page === pageCount} aria-label="Page suivante" title="Page suivante">
          <ChevronRight size={16} aria-hidden="true" />
        </button>
        <button type="button" className="pagination__btn" onClick={() => onPageChange(pageCount)} disabled={page === pageCount} aria-label="Dernière page" title="Dernière page">
          <ChevronsRight size={16} aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
