import { Body, Controller, Get, Headers, HttpCode, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiCreatedResponse, ApiHeader, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuthUser, CurrentUser, Roles } from '../common/auth/auth.decorators';
import { ApiProblems, UuidParam } from '../common/problem/problem.docs';
import { AdminListQuery, CancelOrderRequest, CreateOrderRequest, ListOrdersQuery, RetryPaymentRequest, StatsQuery, UpdateStatusRequest } from './input';
import { OrdersService } from './orders.service';
import { OrderDto, PageDto, StatsDto, view } from './view';

@ApiBearerAuth()
@ApiTags('orders')
@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post()
  @ApiOperation({ operationId: 'createOrder', summary: 'Place an order', description:
    'Reserve stock, pay, then commit or release. A repeated key returns the current order. Changed input returns 422 and concurrent checkout returns 409.' })
  @ApiHeader({ name: 'Idempotency-Key', required: true, schema: { type: 'string', pattern: '^[A-Za-z0-9_-]{8,64}$' } })
  @ApiCreatedResponse({ type: OrderDto, headers: { Location: { schema: { type: 'string' } } } })
  @ApiOkResponse({ type: OrderDto, headers: { 'Idempotent-Replayed': { schema: { type: 'string' } } } })
  @ApiProblems(400, 401, 402, 409, 422, 503)
  async create(@CurrentUser() user: AuthUser, @Body() body: CreateOrderRequest, @Headers('idempotency-key') key: string,
    @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { order, replayed } = await this.orders.create(user, body, key, String(req.id));
    if (replayed) res.status(200).setHeader('Idempotent-Replayed', 'true');
    else res.setHeader('Location', '/orders/' + order.id);
    return order;
  }

  @Get()
  @ApiOperation({ operationId: 'listMyOrders', summary: 'My orders, newest first' })
  @ApiOkResponse({ type: PageDto })
  @ApiProblems(401, 422)
  list(@CurrentUser() user: AuthUser, @Query() query: ListOrdersQuery) {
    return this.orders.list(query, user.id);
  }

  @Get(':orderId')
  @ApiOperation({ operationId: 'getOrder', summary: 'Track one order as its owner or an admin' })
  @ApiOkResponse({ type: OrderDto })
  @ApiProblems(401, 404, 422)
  async get(@CurrentUser() user: AuthUser, @Param('orderId', UuidParam('orderId')) id: string) {
    return view(await this.orders.find(id, user));
  }

  @Post(':orderId/pay')
  @HttpCode(200)
  @ApiOperation({ operationId: 'retryOrderPayment', summary: 'Retry a failed payment at the original prices (owner only)' })
  @ApiOkResponse({ type: OrderDto })
  @ApiProblems(400, 401, 402, 404, 409, 422, 503)
  pay(@CurrentUser() user: AuthUser, @Param('orderId', UuidParam('orderId')) id: string,
    @Body() body: RetryPaymentRequest, @Req() req: Request) {
    return this.orders.retry(id, user, body.payment.cardNumber, String(req.id));
  }

  @Post(':orderId/cancel')
  @HttpCode(200)
  @ApiOperation({ operationId: 'cancelOrder', summary: 'Cancel a confirmed or payment-failed order, refunding if paid' })
  @ApiBody({ type: CancelOrderRequest, required: false })
  @ApiOkResponse({ type: OrderDto })
  @ApiProblems(400, 401, 404, 409, 422, 503)
  cancel(@CurrentUser() user: AuthUser, @Param('orderId', UuidParam('orderId')) id: string,
    @Body() body: CancelOrderRequest, @Req() req: Request) {
    return this.orders.cancel(id, user, body?.reason, String(req.id));
  }
}

@ApiBearerAuth()
@ApiTags('admin')
@Roles('admin')
@Controller('admin/orders')
export class AdminOrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  @ApiOperation({ operationId: 'adminListOrders', summary: 'Filter by status, email substring or ID prefix' })
  @ApiOkResponse({ type: PageDto })
  @ApiProblems(401, 403, 422)
  list(@Query() query: AdminListQuery) {
    return this.orders.list(query);
  }

  @Get('stats')
  @ApiOperation({ operationId: 'adminGetOrderStats', summary: 'Sales per day and orders per status', description:
    'Sales count CONFIRMED, SHIPPED and DELIVERED orders created in the period. A day starts at midnight in Asia/Tehran. `byStatus` covers all orders.' })
  @ApiOkResponse({ type: StatsDto })
  @ApiProblems(401, 403, 422)
  stats(@Query() query: StatsQuery) {
    return this.orders.stats(query.days);
  }

  @Patch(':orderId/status')
  @ApiOperation({ operationId: 'adminUpdateOrderStatus', summary: 'Ship a confirmed order or deliver a shipped order' })
  @ApiOkResponse({ type: OrderDto })
  @ApiProblems(400, 401, 403, 404, 409, 422)
  update(@CurrentUser() user: AuthUser, @Param('orderId', UuidParam('orderId')) id: string,
    @Body() body: UpdateStatusRequest, @Req() req: Request) {
    return this.orders.update(id, user, body, String(req.id));
  }
}
