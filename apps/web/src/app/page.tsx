import { MessagePage } from '@/components/shared/message-page';
import { fa } from '@/messages/fa';

/** Temporary home page. Phase 8b replaces it with the storefront. */
export default function HomePage() {
  const t = fa.common.home;
  return <MessagePage title={t.title} description={t.description} link={{ href: '/admin', label: t.goToAdmin }} />;
}
