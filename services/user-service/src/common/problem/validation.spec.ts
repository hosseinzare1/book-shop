import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { RegisterRequest } from '../../auth/dto/auth.dto';
import { AddressPatch } from '../../addresses/dto/address.dto';
import { ListUsersQuery } from '../../admin/dto/admin.dto';
import { UpdateProfileRequest } from '../../users/dto/profile.dto';
import { ProblemException } from './problem';
import { createValidationPipe, toFieldErrors } from './validation';

async function errorsFor<T extends object>(cls: new () => T, body: object) {
  return toFieldErrors(await validate(plainToInstance(cls, body), { whitelist: true }));
}

describe('validation -> field error codes', () => {
  it('maps every failure of a register body to stable codes', async () => {
    const errors = await errorsFor(RegisterRequest, { email: 'nope', password: 'short', phone: '09121234567' });
    expect(errors).toEqual([
      { field: 'email', code: 'invalid_format', message: 'must be a valid email address' },
      { field: 'password', code: 'too_short', message: expect.any(String) },
      { field: 'fullName', code: 'required', message: 'fullName is required' },
      { field: 'phone', code: 'invalid_format', message: expect.stringContaining('+989') },
    ]);
  });

  it('reports a wrong JSON type as invalid_type', async () => {
    const errors = await errorsFor(RegisterRequest, { email: 'a@b.co', password: 12345678, fullName: 'Sara' });
    expect(errors).toEqual([{ field: 'password', code: 'invalid_type', message: expect.any(String) }]);
  });

  it('normalises the email (trim + lower case)', () => {
    const dto = plainToInstance(RegisterRequest, { email: '  Sara@Example.COM ' });
    expect(dto.email).toBe('sara@example.com');
  });

  it('accepts phone: null in a profile patch but rejects fullName: null', async () => {
    expect(await errorsFor(UpdateProfileRequest, { phone: null })).toEqual([]);
    expect(await errorsFor(UpdateProfileRequest, { fullName: null })).toEqual([
      { field: 'fullName', code: 'required', message: 'fullName is required' },
    ]);
  });

  it('validates address patches only for the fields sent', async () => {
    expect(await errorsFor(AddressPatch, { city: 'Shiraz' })).toEqual([]);
    expect(await errorsFor(AddressPatch, { postalCode: '123', country: 'iran' })).toEqual([
      { field: 'postalCode', code: 'invalid_format', message: 'must be 10 digits' },
      { field: 'country', code: 'invalid_format', message: expect.any(String) },
    ]);
  });

  it('converts and limits pagination query strings', async () => {
    expect(await errorsFor(ListUsersQuery, { page: '2', limit: '50', role: 'admin' })).toEqual([]);
    expect(await errorsFor(ListUsersQuery, { page: '0', limit: '500', role: 'root' })).toEqual([
      { field: 'role', code: 'invalid_value', message: expect.any(String) },
      { field: 'page', code: 'too_small', message: expect.any(String) },
      { field: 'limit', code: 'too_large', message: expect.any(String) },
    ]);
  });

  it('prefixes nested fields with their parent path', () => {
    const errors = toFieldErrors([
      { property: 'items', children: [{ property: '0', children: [{ property: 'qty', value: 99, constraints: { max: 'too many' }, children: [] }] }] },
    ]);
    expect(errors).toEqual([{ field: 'items.0.qty', code: 'too_large', message: 'too many' }]);
  });

  it('the global pipe throws a 422 validation-error problem', async () => {
    const pipe = createValidationPipe();
    const call = pipe.transform({ email: 'x' }, { type: 'body', metatype: RegisterRequest });
    await expect(call).rejects.toBeInstanceOf(ProblemException);
    await call.catch((e: ProblemException) => {
      expect(e.getStatus()).toBe(422);
      expect(e.toBody().type).toBe('https://bookshop.example/problems/validation-error');
      expect((e.toBody().errors as unknown[]).length).toBe(3);
    });
  });
});
