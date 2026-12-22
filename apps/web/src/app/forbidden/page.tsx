import { LogoutButton } from '@/features/auth/logout-button';
import { MessagePage } from '@/components/shared/message-page';
import { fa } from '@/messages/fa';

export default function ForbiddenPage() {
  const t = fa.common.forbidden;
  return (
    <>
      <MessagePage title={t.title} description={t.description} link={{ href: '/', label: fa.common.actions.backToHome }} />
      <div className="fixed end-4 top-4">
        <LogoutButton />
      </div>
    </>
  );
}
