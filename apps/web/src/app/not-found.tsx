import { MessagePage } from '@/components/shared/message-page';
import { fa } from '@/messages/fa';

export default function NotFound() {
  const t = fa.common.notFound;
  return <MessagePage title={t.title} description={t.description} link={{ href: '/', label: fa.common.actions.backToHome }} />;
}
