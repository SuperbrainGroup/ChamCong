import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Inbox } from 'lucide-react';

export const DEFAULT_PAGE_SIZE_OPTIONS = [10, 20, 50, 100];

export function useTablePagination<T>(items: T[], defaultPageSize = 10) {
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(defaultPageSize);

  const totalCount = items.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  const paginatedItems = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return items.slice(start, start + pageSize);
  }, [items, safePage, pageSize]);

  const handlePageSizeChange = (nextSize: number) => {
    setPageSize(nextSize);
    setPage(1);
  };

  return {
    page: safePage,
    setPage,
    pageSize,
    setPageSize: handlePageSizeChange,
    totalCount,
    totalPages,
    paginatedItems,
    startIndex: totalCount === 0 ? 0 : (safePage - 1) * pageSize + 1,
    endIndex: Math.min(safePage * pageSize, totalCount),
  };
}

export interface TablePaginationBarProps {
  page: number;
  pageSize: number;
  totalCount: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  pageSizeOptions?: number[];
  itemLabel?: string;
}

export const TablePaginationBar: React.FC<TablePaginationBarProps> = ({
  page,
  pageSize,
  totalCount,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
  itemLabel = 'bản ghi',
}) => {
  if (totalCount <= 0) return null;

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(safePage * pageSize, totalCount);

  const pageNumbers = useMemo(() => {
    const pages: Array<number | 'ellipsis'> = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
      return pages;
    }
    pages.push(1);
    if (safePage > 3) pages.push('ellipsis');
    const low = Math.max(2, safePage - 1);
    const high = Math.min(totalPages - 1, safePage + 1);
    for (let i = low; i <= high; i++) pages.push(i);
    if (safePage < totalPages - 2) pages.push('ellipsis');
    pages.push(totalPages);
    return pages;
  }, [safePage, totalPages]);

  return (
    <div className="sb-dt-footer">
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
        <span>
          Hiển thị <strong>{start}</strong>–<strong>{end}</strong> / <strong>{totalCount}</strong> {itemLabel}
        </span>

        {onPageSizeChange && (
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}>
            <span style={{ color: '#64748b' }}>Mỗi trang:</span>
            <select
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              style={{
                height: '30px',
                padding: '0 8px',
                borderRadius: '8px',
                border: '1px solid #cbd5e1',
                backgroundColor: '#ffffff',
                color: '#1e293b',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
        <button
          type="button"
          className="sb-dt-page-btn"
          disabled={safePage <= 1}
          onClick={() => onPageChange(1)}
          title="Trang đầu"
          aria-label="Trang đầu"
        >
          <ChevronsLeft size={14} />
        </button>
        <button
          type="button"
          className="sb-dt-page-btn"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          title="Trang trước"
          aria-label="Trang trước"
        >
          <ChevronLeft size={14} />
        </button>

        {pageNumbers.map((item, idx) =>
          item === 'ellipsis' ? (
            <span key={`e-${idx}`} style={{ padding: '0 4px', color: '#94a3b8', fontWeight: 700 }}>
              …
            </span>
          ) : (
            <button
              key={item}
              type="button"
              className={`sb-dt-page-btn ${item === safePage ? 'active' : ''}`}
              aria-current={item === safePage ? 'page' : undefined}
              aria-label={`Trang ${item}`}
              onClick={() => onPageChange(item)}
            >
              {item}
            </button>
          )
        )}

        <button
          type="button"
          className="sb-dt-page-btn"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
          title="Trang sau"
          aria-label="Trang sau"
        >
          <ChevronRight size={14} />
        </button>
        <button
          type="button"
          className="sb-dt-page-btn"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(totalPages)}
          title="Trang cuối"
          aria-label="Trang cuối"
        >
          <ChevronsRight size={14} />
        </button>
      </div>
    </div>
  );
};

export interface DataTableColumn<T> {
  key: string;
  header: React.ReactNode;
  align?: 'left' | 'center' | 'right';
  width?: string | number;
  minWidth?: string | number;
  headerClassName?: string;
  cellClassName?: string;
  nowrap?: boolean;
  render: (row: T, index: number) => React.ReactNode;
}

export interface ServerPaginationConfig {
  page: number;
  pageSize: number;
  totalCount: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
}

export interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  data: T[];
  rowKey: (row: T, index: number) => string | number;
  loading?: boolean;
  loadingText?: string;
  emptyMessage?: string;
  emptySubMessage?: string;
  defaultPageSize?: number;
  pageSizeOptions?: number[];
  itemLabel?: string;
  serverPagination?: ServerPaginationConfig;
  toolbar?: React.ReactNode;
  footerRow?: React.ReactNode;
  onRowClick?: (row: T) => void;
  rowClassName?: (row: T, index: number) => string;
  compact?: boolean;
  stickyHeader?: boolean;
  maxHeight?: string;
  flat?: boolean;
  className?: string;
  disablePagination?: boolean;
}

export function DataTable<T>({
  columns,
  data,
  rowKey,
  loading = false,
  loadingText = 'Đang tải dữ liệu...',
  emptyMessage = 'Chưa có dữ liệu hiển thị.',
  emptySubMessage,
  defaultPageSize = 10,
  pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
  itemLabel = 'bản ghi',
  serverPagination,
  toolbar,
  footerRow,
  onRowClick,
  rowClassName,
  compact = false,
  stickyHeader = false,
  maxHeight,
  flat = false,
  className = '',
  disablePagination = false,
}: DataTableProps<T>) {
  const clientPag = useTablePagination(data, defaultPageSize);

  const visibleRows = disablePagination || serverPagination ? data : clientPag.paginatedItems;
  const currentPage = serverPagination ? serverPagination.page : clientPag.page;
  const currentPageSize = serverPagination ? serverPagination.pageSize : clientPag.pageSize;
  const totalCount = serverPagination ? serverPagination.totalCount : clientPag.totalCount;
  const handlePageChange = serverPagination ? serverPagination.onPageChange : clientPag.setPage;
  const handlePageSizeChange = serverPagination
    ? serverPagination.onPageSizeChange
    : clientPag.setPageSize;

  return (
    <div className={`sb-dt-card ${flat ? 'sb-dt-flat' : ''} ${className}`}>
      {toolbar && <div className="sb-dt-toolbar">{toolbar}</div>}

      <div className="sb-dt-scroll" style={maxHeight ? { maxHeight, overflowY: 'auto' } : undefined}>
        <table
          className={`sb-dt-table ${compact ? 'sb-dt-compact' : ''} ${stickyHeader ? 'sb-dt-sticky' : ''}`}
        >
          <thead>
            <tr>
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={col.headerClassName}
                  style={{
                    textAlign: col.align || 'left',
                    width: col.width,
                    minWidth: col.minWidth,
                  }}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {loading ? (
              Array.from({ length: Math.min(5, Math.max(3, currentPageSize)) }).map((_, rowIdx) => (
                <tr key={`skeleton-row-${rowIdx}`} aria-hidden="true">
                  {columns.map((col, colIdx) => {
                    const widthPct = colIdx === 0 ? '74%' : colIdx === columns.length - 1 ? '48%' : `${58 + ((rowIdx * 17 + colIdx * 13) % 30)}%`;
                    return (
                      <td
                        key={`sk-${rowIdx}-${col.key}`}
                        style={{
                          textAlign: col.align || 'left',
                          width: col.width,
                          minWidth: col.minWidth,
                        }}
                      >
                        <div
                          className="sb-skeleton"
                          style={{
                            height: compact ? '12px' : '14px',
                            width: widthPct,
                            marginLeft: col.align === 'right' ? 'auto' : col.align === 'center' ? 'auto' : undefined,
                            marginRight: col.align === 'center' ? 'auto' : undefined,
                          }}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))
            ) : visibleRows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} style={{ padding: '40px 16px', textAlign: 'center' }}>
                  <div className="sb-empty-state" style={{ padding: '8px 16px' }}>
                    <div className="sb-empty-icon" aria-hidden="true">
                      <Inbox size={22} />
                    </div>
                    <div style={{ fontSize: '13.5px', fontWeight: 700, color: 'var(--color-text-primary)' }}>
                      {emptyMessage}
                    </div>
                    {emptySubMessage && (
                      <div style={{ fontSize: '12px', color: 'var(--color-text-tertiary)' }}>
                        {emptySubMessage}
                      </div>
                    )}
                  </div>
                </td>
              </tr>
            ) : (
              visibleRows.map((row, idx) => {
                const globalIndex = (currentPage - 1) * currentPageSize + idx;
                const extraCls = rowClassName ? rowClassName(row, globalIndex) : '';
                return (
                  <tr
                    key={rowKey(row, globalIndex)}
                    className={extraCls}
                    style={onRowClick ? { cursor: 'pointer' } : undefined}
                    tabIndex={onRowClick ? 0 : undefined}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    onKeyDown={
                      onRowClick
                        ? (e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onRowClick(row);
                            }
                          }
                        : undefined
                    }
                  >
                    {columns.map((col) => (
                      <td
                        key={col.key}
                        className={col.cellClassName}
                        style={{
                          textAlign: col.align || 'left',
                          whiteSpace: col.nowrap ? 'nowrap' : undefined,
                          width: col.width,
                          minWidth: col.minWidth,
                        }}
                      >
                        {col.render(row, globalIndex)}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>

          {footerRow && <tfoot>{footerRow}</tfoot>}
        </table>
      </div>

      {!loading && !disablePagination && (
        <TablePaginationBar
          page={currentPage}
          pageSize={currentPageSize}
          totalCount={totalCount}
          onPageChange={handlePageChange}
          onPageSizeChange={handlePageSizeChange}
          pageSizeOptions={pageSizeOptions}
          itemLabel={itemLabel}
        />
      )}
    </div>
  );
}

export interface DataTableShellProps {
  toolbar?: React.ReactNode;
  children: React.ReactNode;
  pagination?: TablePaginationBarProps | null;
  flat?: boolean;
  className?: string;
  maxHeight?: string;
}

/**
 * Wrapper đồng bộ phong cách DataTable + Paging cho các bảng phức tạp có nhiều dòng gộp hoặc cột ma trận.
 */
export const DataTableShell: React.FC<DataTableShellProps> = ({
  toolbar,
  children,
  pagination,
  flat = false,
  className = '',
  maxHeight,
}) => {
  return (
    <div className={`sb-dt-card ${flat ? 'sb-dt-flat' : ''} ${className}`}>
      {toolbar && <div className="sb-dt-toolbar">{toolbar}</div>}
      <div className="sb-dt-scroll" style={maxHeight ? { maxHeight, overflowY: 'auto' } : undefined}>
        {children}
      </div>
      {pagination && <TablePaginationBar {...pagination} />}
    </div>
  );
};
