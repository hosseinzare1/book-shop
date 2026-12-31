import { BookOpen, Brain, Fingerprint, Heart, Hourglass, Landmark, Lightbulb, Rocket, ToyBrick, UserRound, WandSparkles, type LucideIcon } from 'lucide-react';

type CategoryStyle = { Icon: LucideIcon; color: string };

const styles: Record<string, CategoryStyle> = {
  fantasy: { Icon: WandSparkles, color: 'bg-lilac' },
  'science-fiction': { Icon: Rocket, color: 'bg-sky' },
  mystery: { Icon: Fingerprint, color: 'bg-sun' },
  romance: { Icon: Heart, color: 'bg-coral' },
  classics: { Icon: Landmark, color: 'bg-mint' },
  history: { Icon: Hourglass, color: 'bg-sun' },
  biography: { Icon: UserRound, color: 'bg-sky' },
  philosophy: { Icon: Lightbulb, color: 'bg-lilac' },
  psychology: { Icon: Brain, color: 'bg-mint' },
  children: { Icon: ToyBrick, color: 'bg-coral' },
};

/** The icon and colour block of a category. A new category works too, with a plain icon. */
export function categoryStyle(slug = ''): CategoryStyle {
  return styles[slug] ?? { Icon: BookOpen, color: 'bg-lilac' };
}
