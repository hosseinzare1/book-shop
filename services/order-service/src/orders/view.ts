import { ApiProperty } from '@nestjs/swagger';
import { Order, OrderItem, Prisma, StatusChange } from '../generated/prisma/client';
import { AddressInput } from './input';
import { statuses } from './state';

export const detail = {
  items: { orderBy: { id: 'asc' } },
  history: { orderBy: [{ at: 'asc' }, { id: 'asc' }] },
} satisfies Prisma.OrderInclude;
export type Snapshot = Order & { items: OrderItem[] };
export type Tracked = Snapshot & { history: StatusChange[] };

class MoneyDto {
  @ApiProperty({ type: 'integer', format: 'int64', minimum: 0 }) amountMinor: number;
  @ApiProperty({ enum: ['IRR'] }) currency: string;
}

export function money(value: bigint) {
  if (!Number.isSafeInteger(Number(value))) throw new Error('IRR amount exceeds JSON integer precision');
  return { amountMinor: Number(value), currency: 'IRR' };
}

class ItemDto {
  @ApiProperty({ format: 'uuid' }) bookId: string;
  @ApiProperty() title: string;
  @ApiProperty() unitPrice: MoneyDto;
  @ApiProperty({ type: 'integer' }) quantity: number;
  @ApiProperty() lineTotal: MoneyDto;
}

class ChangeDto {
  @ApiProperty({ enum: [...statuses], nullable: true }) fromStatus: string | null;
  @ApiProperty({ enum: [...statuses] }) toStatus: string;
  @ApiProperty({ type: String, nullable: true }) reason: string | null;
  @ApiProperty() at: Date;
}

class PaymentDto {
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) paymentId: string | null;
  @ApiProperty({ enum: ['SUCCEEDED', 'DECLINED', 'FAILED', 'REFUNDED'], nullable: true }) status: string | null;
  @ApiProperty({ type: String, nullable: true }) failureCode: string | null;
  @ApiProperty({ type: 'integer' }) attempts: number;
}

export class SummaryDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) userId: string;
  @ApiProperty({ format: 'email' }) customerEmail: string;
  @ApiProperty({ enum: [...statuses] }) status: string;
  @ApiProperty() total: MoneyDto;
  @ApiProperty({ type: 'integer' }) itemCount: number;
  @ApiProperty() createdAt: Date;
  @ApiProperty() updatedAt: Date;
}

export class OrderDto extends SummaryDto {
  @ApiProperty() customerName: string;
  @ApiProperty({ type: String, nullable: true }) customerPhone: string | null;
  @ApiProperty({ type: [ItemDto] }) items: ItemDto[];
  @ApiProperty() shippingAddress: AddressInput;
  @ApiProperty() payment: PaymentDto;
  @ApiProperty({ type: [ChangeDto] }) statusHistory: ChangeDto[];
}

export class PageDto {
  @ApiProperty({ type: [SummaryDto] }) items: SummaryDto[];
  @ApiProperty({ type: 'integer' }) page: number;
  @ApiProperty({ type: 'integer' }) limit: number;
  @ApiProperty({ type: 'integer' }) total: number;
}

class StatusCountDto {
  @ApiProperty({ enum: [...statuses] }) status: string;
  @ApiProperty({ type: 'integer', minimum: 0 }) count: number;
}

class DailySalesDto {
  @ApiProperty({ format: 'date', example: '2026-12-31', description: 'Day in Asia/Tehran.' }) date: string;
  @ApiProperty() sales: MoneyDto;
  @ApiProperty({ type: 'integer', minimum: 0 }) orderCount: number;
}

export class StatsDto {
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 90 }) days: number;
  @ApiProperty() sales: MoneyDto;
  @ApiProperty({ type: 'integer', minimum: 0 }) orderCount: number;
  @ApiProperty({ type: [StatusCountDto] }) byStatus: StatusCountDto[];
  @ApiProperty({ type: [DailySalesDto] }) daily: DailySalesDto[];
}

export function summary(order: Snapshot): SummaryDto {
  const { id, userId, customerEmail, status, createdAt, updatedAt } = order;
  return { id, userId, customerEmail, status, createdAt, updatedAt, total: money(order.totalMinor),
    itemCount: order.items.reduce((sum, item) => sum + item.quantity, 0) };
}

export function line(item: OrderItem) {
  return { bookId: item.bookId, title: item.titleSnapshot, quantity: item.quantity, unitPrice: money(item.unitPriceMinor) };
}

export function view(order: Tracked) {
  return {
    ...summary(order), customerName: order.customerName, customerPhone: order.customerPhone,
    shippingAddress: order.shippingAddress,
    items: order.items.map((item) => ({ ...line(item), lineTotal: money(item.unitPriceMinor * BigInt(item.quantity)) })),
    payment: { paymentId: order.paymentId, status: order.paymentStatus, failureCode: order.paymentFailureCode, attempts: order.paymentAttempts },
    statusHistory: order.history.map(({ fromStatus, toStatus, reason, at }) => ({ fromStatus, toStatus, reason, at })),
  };
}
