import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createMyAddress, deleteMyAddress, listMyAddresses, updateMyAddress } from '@/lib/api/users';
import type { AddressInput, AddressPatch } from '@/lib/api/types';

const addressesKey = ['my-addresses'];

export function useMyAddresses() {
  return useQuery({ queryKey: addressesKey, queryFn: listMyAddresses });
}

function useAddressMutation<T>(mutationFn: (input: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: addressesKey }),
  });
}

/** Adds an address, or changes the one with this id. */
export function useSaveAddress(addressId?: string) {
  return useAddressMutation((input: AddressInput) =>
    addressId ? updateMyAddress(addressId, input) : createMyAddress(input),
  );
}

export function useUpdateAddress(addressId: string) {
  return useAddressMutation((patch: AddressPatch) => updateMyAddress(addressId, patch));
}

export function useDeleteAddress() {
  return useAddressMutation(deleteMyAddress);
}
