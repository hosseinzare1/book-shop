import { PageHeader } from '@/components/shared/page-header';
import { EmptyState } from '@/components/shared/states';
import { fa } from '@/messages/fa';

/** Keeps the sidebar link working until the section is built. */
export function PlaceholderSection({ title, description }: { title: string; description?: string }) {
  return (
    <>
      <PageHeader title={title} description={description} />
      <div className="bg-card rounded-lg border">
        <EmptyState message={fa.common.placeholder} />
      </div>
    </>
  );
}
