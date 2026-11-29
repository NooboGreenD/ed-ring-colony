import type { Metadata } from 'next';
import GalaxyGame from '@/components/ColonialGame/GalaxyGame';

export const metadata: Metadata = {
  title: 'ColonialGame — Рубеж кольца',
  description: 'Бесконечная экономическая космическая стратегия: колонии, технологии и общая карта владений.',
  robots: { index: false, follow: false },
};

/** Intentionally unlisted. This is not an authentication/access-control boundary. */
export default function ColonialGamePage() {
  return <GalaxyGame />;
}
