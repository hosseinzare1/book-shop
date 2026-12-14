import { ApiProperty } from '@nestjs/swagger';
import { SLUG } from '../common/problem/validators';

export class CategoryDto {
  @ApiProperty({ pattern: SLUG.source, maxLength: 50, example: 'science-fiction' }) slug: string;
  @ApiProperty({ description: 'Display name in Persian.', example: 'علمی‌تخیلی' }) name: string;
  @ApiProperty({ minimum: 0, example: 38 }) bookCount: number;
}

export class CategoryListDto {
  @ApiProperty({ type: [CategoryDto] }) items: CategoryDto[];
}
