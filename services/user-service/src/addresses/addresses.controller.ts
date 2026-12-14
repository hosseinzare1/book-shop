import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../common/auth/auth.decorators';
import { ApiProblems, UuidParam } from '../common/problem/problem.docs';
import { AddressesService } from './addresses.service';
import { AddressDto, AddressInput, AddressListDto, AddressPatch, toAddressDto } from './dto/address.dto';

@ApiTags('addresses')
@ApiBearerAuth()
@Controller('users/me/addresses')
export class AddressesController {
  constructor(private readonly addresses: AddressesService) {}

  @Get()
  @ApiOperation({ operationId: 'listMyAddresses', summary: 'List my addresses', description: 'At most 10; the default comes first.' })
  @ApiOkResponse({ type: AddressListDto })
  @ApiProblems(401)
  async list(@CurrentUser() caller: AuthUser): Promise<AddressListDto> {
    return { items: (await this.addresses.list(caller.id)).map(toAddressDto) };
  }

  @Post()
  @ApiOperation({
    operationId: 'createMyAddress',
    summary: 'Add an address',
    description: 'The first address becomes the default. `isDefault: true` clears it on the others. An 11th address is 422 (`addresses`, `too_long`).',
  })
  @ApiCreatedResponse({ type: AddressDto })
  @ApiProblems(400, 401, 422)
  async create(@CurrentUser() caller: AuthUser, @Body() body: AddressInput): Promise<AddressDto> {
    return toAddressDto(await this.addresses.create(caller.id, body));
  }

  @Patch(':addressId')
  @ApiOperation({ operationId: 'updateMyAddress', summary: 'Update one of my addresses' })
  @ApiOkResponse({ type: AddressDto })
  @ApiProblems(400, 401, 404, 422)
  async update(
    @CurrentUser() caller: AuthUser,
    @Param('addressId', UuidParam('addressId')) addressId: string,
    @Body() body: AddressPatch,
  ): Promise<AddressDto> {
    return toAddressDto(await this.addresses.update(caller.id, addressId, body));
  }

  @Delete(':addressId')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'deleteMyAddress',
    summary: 'Delete one of my addresses',
    description: 'If the default address is deleted, the newest remaining address becomes the default.',
  })
  @ApiNoContentResponse({ description: 'Deleted.' })
  @ApiProblems(401, 404, 422)
  async remove(@CurrentUser() caller: AuthUser, @Param('addressId', UuidParam('addressId')) addressId: string): Promise<void> {
    await this.addresses.remove(caller.id, addressId);
  }
}
