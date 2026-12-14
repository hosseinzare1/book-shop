import { Injectable } from '@nestjs/common';
import { Problems } from '../common/problem/problem';
import type { Address } from '../generated/prisma/client';
import { PrismaService, Tx } from '../prisma/prisma.service';
import { AddressInput, AddressPatch } from './dto/address.dto';

export const MAX_ADDRESSES = 10;

/**
 * Rules: at most 10 per user; exactly one default when there is at least one address
 * (the first becomes default; deleting the default promotes the newest remaining one).
 * Every write locks the user's row first, so concurrent writes for one user run one after another.
 */
@Injectable()
export class AddressesService {
  constructor(private readonly prisma: PrismaService) {}

  list(userId: string): Promise<Address[]> {
    return this.prisma.address.findMany({ where: { userId }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }] });
  }

  create(userId: string, input: AddressInput): Promise<Address> {
    return this.prisma.$transaction(async (tx) => {
      await lockUser(tx, userId);
      const count = await tx.address.count({ where: { userId } });
      if (count >= MAX_ADDRESSES) {
        throw Problems.validation([{ field: 'addresses', code: 'too_long', message: `a user can have at most ${MAX_ADDRESSES} addresses` }]);
      }
      const isDefault = count === 0 || input.isDefault === true;
      if (isDefault) await tx.address.updateMany({ where: { userId, isDefault: true }, data: { isDefault: false } });
      return tx.address.create({
        data: { ...input, line2: input.line2 ?? null, country: input.country ?? 'IR', isDefault, userId },
      });
    });
  }

  update(userId: string, addressId: string, patch: AddressPatch): Promise<Address> {
    if (Object.values(patch).every((v) => v === undefined)) {
      throw Problems.validation([{ field: '', code: 'required', message: 'send at least one field' }]);
    }
    if (patch.isDefault === false) {
      throw Problems.validation([
        { field: 'isDefault', code: 'invalid_value', message: 'cannot unset the default; make another address the default instead' },
      ]);
    }
    return this.prisma.$transaction(async (tx) => {
      await lockUser(tx, userId);
      await findOwn(tx, userId, addressId);
      if (patch.isDefault) {
        await tx.address.updateMany({ where: { userId, isDefault: true, NOT: { id: addressId } }, data: { isDefault: false } });
      }
      return tx.address.update({ where: { id: addressId }, data: patch });
    });
  }

  async remove(userId: string, addressId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await lockUser(tx, userId);
      const address = await findOwn(tx, userId, addressId);
      await tx.address.delete({ where: { id: addressId } });
      if (address.isDefault) {
        const newest = await tx.address.findFirst({ where: { userId }, orderBy: { createdAt: 'desc' } });
        if (newest) await tx.address.update({ where: { id: newest.id }, data: { isDefault: true } });
      }
    });
  }
}

async function lockUser(tx: Tx, userId: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
}

/** Someone else's address is reported as not found, never as forbidden. */
async function findOwn(tx: Tx, userId: string, addressId: string): Promise<Address> {
  const address = await tx.address.findFirst({ where: { id: addressId, userId } });
  if (!address) throw Problems.notFound('Address not found.');
  return address;
}
