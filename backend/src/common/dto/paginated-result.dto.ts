import { ApiProperty } from '@nestjs/swagger';

export class PaginationMetaDto {
  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 20 })
  limit: number;

  @ApiProperty({ example: 137, description: 'Total rows matching the query' })
  total: number;

  @ApiProperty({ example: 7 })
  totalPages: number;
}

/** Envelope returned by every list endpoint, so clients paginate identically. */
export class PaginatedResult<T> {
  data: T[];
  meta: PaginationMetaDto;
}

export function buildPaginatedResult<T>(
  data: T[],
  total: number,
  page: number,
  limit: number,
): PaginatedResult<T> {
  return {
    data,
    meta: {
      page,
      limit,
      total,
      totalPages: limit > 0 ? Math.ceil(total / limit) : 0,
    },
  };
}
