import React from 'react';
import { Pagination } from '../../common/Pagination';

interface PaginationBarProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (nextPage: number) => void;
}

export const PaginationBar: React.FC<PaginationBarProps> = ({
  page,
  pageSize,
  total,
  onPageChange,
}) => {
  return (
    <Pagination
      currentPage={page}
      totalItems={total}
      itemsPerPage={pageSize}
      onPageChange={onPageChange}
      className="px-2"
    />
  );
};
