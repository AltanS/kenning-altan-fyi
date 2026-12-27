/**
 * CLI Type Definitions
 */

export type OutputFormat = 'table' | 'json' | 'ids' | 'raw';

export interface TableColumn<T> {
  header: string;
  key: keyof T | ((item: T) => string);
  width?: number;
  align?: 'left' | 'center' | 'right';
}

export interface PaginationInfo {
  total: number;
  limit: number;
  offset: number;
}
