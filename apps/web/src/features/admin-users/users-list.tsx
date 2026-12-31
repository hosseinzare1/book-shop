'use client';

import { DataTable, type Column } from '@/components/shared/data-table';
import { FilterSelect } from '@/components/shared/filter-select';
import { SearchInput } from '@/components/shared/search-input';
import { StatusBadge } from '@/components/shared/status-badge';
import { useListParams } from '@/hooks/use-list-params';
import type { User, UserRole } from '@/lib/api/types';
import { formatDate, toPersianDigits } from '@/lib/format';
import { fa } from '@/messages/fa';
import { ChangeRoleButton } from './change-role-button';
import { useUsers } from './queries';

const t = fa.adminUsers;
const PAGE_SIZE = 20;

const roles: UserRole[] = ['customer', 'admin'];
const roleOptions = roles.map((role) => ({ value: role, label: fa.statuses.role[role].label }));

export function UsersList({ currentUserId }: { currentUserId: string }) {
  // 1. Search, filter and page come from the URL.
  const { page, get, setParams } = useListParams();
  const q = get('q');
  const role = roles.find((value) => value === get('role'));

  // 2. Load the matching page of users.
  const users = useUsers({ q: q || undefined, role, page, limit: PAGE_SIZE });

  // 3. Describe the columns.
  const columns: Column<User>[] = [
    {
      id: 'fullName',
      header: t.columns.fullName,
      cell: (user) => (
        <span className="flex items-center gap-3">
          <span aria-hidden className="bg-lilac flex size-10 shrink-0 items-center justify-center rounded-full font-bold">
            {[...user.fullName][0]}
          </span>
          <bdi className="font-bold">{user.fullName}</bdi>
        </span>
      ),
    },
    { id: 'email', header: t.columns.email, className: 'min-w-48 whitespace-normal break-all', cell: (user) => <bdi>{user.email}</bdi> },
    {
      id: 'phone',
      header: t.columns.phone,
      cell: (user) => <bdi dir="ltr">{user.phone ? toPersianDigits(user.phone) : fa.common.noValue}</bdi>,
    },
    { id: 'role', header: t.columns.role, cell: (user) => <StatusBadge type="role" status={user.role} /> },
    { id: 'createdAt', header: t.columns.createdAt, cell: (user) => formatDate(user.createdAt) },
    {
      id: 'actions',
      header: fa.common.table.actions,
      cell: (user) =>
        user.id === currentUserId ? (
          <span className="text-muted-foreground text-sm">{t.you}</span>
        ) : (
          <ChangeRoleButton user={user} />
        ),
    },
  ];

  // 4. Show the filters and the table.
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <SearchInput value={q} onChange={(value) => setParams({ q: value })} placeholder={t.searchPlaceholder} />
        <FilterSelect
          label={t.filterRole}
          value={role ?? ''}
          onChange={(value) => setParams({ role: value })}
          options={roleOptions}
        />
      </div>
      <DataTable
        columns={columns}
        query={users}
        getRowId={(user) => user.id}
        onPageChange={(next) => setParams({ page: next })}
        emptyMessage={t.empty}
      />
    </div>
  );
}
