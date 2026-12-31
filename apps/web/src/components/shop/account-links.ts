import { Bell, Package, UserRound } from 'lucide-react';
import { fa } from '@/messages/fa';

/** The customer's own pages, in the header, the phone menu, the footer and next to the pages themselves. */
export const accountLinks = [
  { href: '/orders', label: fa.account.orders.title, icon: Package },
  { href: '/profile', label: fa.account.profile.title, icon: UserRound },
  { href: '/notifications', label: fa.account.notifications.title, icon: Bell },
];
