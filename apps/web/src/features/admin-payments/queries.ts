import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getSimulation, updateSimulation } from '@/lib/api/payments';

const simulationKey = ['admin-simulation'];

export function useSimulation() {
  return useQuery({ queryKey: simulationKey, queryFn: getSimulation });
}

export function useUpdateSimulation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateSimulation,
    onSuccess: (simulation) => queryClient.setQueryData(simulationKey, simulation),
  });
}
