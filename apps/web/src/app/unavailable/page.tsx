import { MessagePage } from '@/components/shared/message-page';
import { fa } from '@/messages/fa';

/** proxy.ts shows this when User Service is down and the session cannot be refreshed. */
export default function UnavailablePage() {
  const t = fa.common.unavailable;
  return <MessagePage title={t.title} description={t.description} link={{ href: '/', label: fa.common.actions.backToHome }} />;
}
