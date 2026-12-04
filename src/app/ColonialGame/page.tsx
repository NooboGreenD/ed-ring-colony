import type { Metadata } from 'next';
import GalaxyGame from '@/components/ColonialGame/GalaxyGame';

export const metadata: Metadata = {
  title: 'ColonialGame — Рубеж кольца',
  description: 'Бесконечная экономическая космическая стратегия: колонии, технологии и общая карта владений.',
  robots: { index: false, follow: false },
};

/** Listed at /mini-games; the game owns the viewport and links back to the catalogue. */
export default function ColonialGamePage() {
  return <GalaxyGame />;
}
