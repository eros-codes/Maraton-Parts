import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  UseGuards,
  ForbiddenException,
  Headers,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { OrdersService } from './orders.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { QuoteOrderDto } from './dto/quote-order.dto';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';
import { FilterOrderDto } from './dto/filter-order.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import userRoleEnum from '../users/enums/userRoleEnum';
import {
  CurrentUser,
  CurrentUserPayload,
} from '../auth/decorators/current-user.decorator';
import { ParseIdPipe } from '../common/pipes/parse-id.pipe';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { RequiresConfirmation } from '../common/security/admin-confirmation';
import OrderStatusEnum from './enums/order-status.enum';
import { AppError } from '../common/errors/app-error';
import { ErrorCodes } from '../common/errors/error-codes';

@UseGuards(JwtAuthGuard)
@ApiTags('Orders')
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  // The price checkout shows before the customer pays - see
  // OrdersService.quote. It also tries discount codes, so it is limited
  // like placing an order, a little more loosely because one checkout asks
  // again whenever the address, courier or payment choice changes.
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  @Post('quote')
  async quote(
    @Body() dto: QuoteOrderDto,
    @CurrentUser() currentUser: CurrentUserPayload,
  ) {
    const quote = await this.ordersService.quote(currentUser.userId, dto);
    return { data: quote, message: 'Order priced' };
  }

  // Each attempt may try a discount code or open a gateway session, so it
  // keeps a tighter limit than the site-wide one.
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post()
  async create(
    @Body() createOrderDto: CreateOrderDto,
    @CurrentUser() currentUser: CurrentUserPayload,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    if (!idempotencyKey || !/^[A-Za-z0-9_-]{8,64}$/.test(idempotencyKey)) {
      throw AppError.badRequest(
        ErrorCodes.IDEMPOTENCY_KEY_REQUIRED,
        'An Idempotency-Key header is required: 8-64 characters of A-Z, a-z, 0-9, "-" or "_", unique per checkout attempt (a UUID works well)',
      );
    }
    const { order, paymentUrl } = await this.ordersService.create(
      currentUser.userId,
      createOrderDto,
      idempotencyKey,
    );
    return {
      data: paymentUrl ? { order, paymentUrl } : order,
      message: paymentUrl
        ? 'Order created - redirect the user to paymentUrl to complete payment'
        : 'Order Created Successfully',
    };
  }

  @Get()
  async findAll(
    @Query() query: FilterOrderDto,
    @CurrentUser() currentUser: CurrentUserPayload,
  ) {
    const isAdmin = currentUser.role === userRoleEnum.AdminUser;
    const orders = await this.ordersService.findAll(
      currentUser.userId,
      query,
      isAdmin,
    );
    return { data: orders, message: 'Orders Found' };
  }

  @Get(':id')
  async findOne(
    @Param('id', ParseIdPipe) id: number,
    @CurrentUser() currentUser: CurrentUserPayload,
  ) {
    const order = await this.ordersService.findOne(id);
    const isOwner = order.user.id === currentUser.userId;
    const isAdmin = currentUser.role === userRoleEnum.AdminUser;
    if (!isOwner && !isAdmin) {
      throw new ForbiddenException('You can only view your own orders');
    }
    return { data: order, message: 'Order Found' };
  }

  // There is no editing a placed order: cancel it and order again. A
  // customer's edit used to keep the discount a big basket had earned while
  // the basket shrank to one part, and the shipping price of the address it
  // no longer went to. Neither app ever offered it.

  // Marking an order paid by hand says money arrived that no gateway saw -
  // cancelled afterwards, it becomes a wallet balance.
  @RequiresConfirmation(
    (request) =>
      (request.body as { status?: unknown })?.status === undefined ||
      String((request.body as { status?: unknown }).status) ===
        String(OrderStatusEnum.Paid),
  )
  @UseGuards(RolesGuard)
  @Roles(userRoleEnum.AdminUser)
  @Patch(':id/status')
  async updateStatus(
    @Param('id', ParseIdPipe) id: number,
    @Body() updateOrderStatusDto: UpdateOrderStatusDto,
    @CurrentUser() currentUser: CurrentUserPayload,
  ) {
    const updatedOrder = await this.ordersService.updateStatus(
      id,
      updateOrderStatusDto,
      { userId: currentUser.userId, label: currentUser.mobile ?? null },
    );
    return { data: updatedOrder, message: 'Order status updated successfully' };
  }

  // Staff delete; a customer's DELETE cancels instead. A deleted order
  // vanishes from the panel, and a customer must not be able to make an
  // order - least of all a refunded one - disappear from the shop's books.
  @Delete(':id')
  async remove(
    @Param('id', ParseIdPipe) id: number,
    @CurrentUser() currentUser: CurrentUserPayload,
  ) {
    const existing = await this.ordersService.findOne(id);
    const isOwner = existing.user.id === currentUser.userId;
    const isAdmin = currentUser.role === userRoleEnum.AdminUser;
    if (!isOwner && !isAdmin) {
      throw new ForbiddenException('You can only delete your own orders');
    }
    if (!isAdmin) {
      const cancelled = await this.ordersService.cancelByCustomer(id, {
        userId: currentUser.userId,
        label: currentUser.mobile ?? null,
      });
      return { data: cancelled, message: 'Order Cancelled Successfully' };
    }
    await this.ordersService.remove(id);
    return { message: 'Order Deleted Successfully' };
  }
}
