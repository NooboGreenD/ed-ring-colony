import type { Metadata } from 'next';
import ColonialGameHub from '@/components/ColonialGame/ColonialGameHub';

export const metadata: Metadata = {
  title: 'ColonialGame — Рубеж кольца',
  description: 'Экспериментальная одиночная стратегия о развитии и снабжении колонии.',
  robots: { index: false, follow: false },
};

/** Intentionally unlisted. This is not an authentication/access-control boundary. */
export default function ColonialGamePage() {
  return <ColonialGameHub />;
}
