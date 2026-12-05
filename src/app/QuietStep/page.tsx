import type { Metadata } from 'next';
import QuietStep from '@/components/QuietStep/QuietStep';

export const metadata: Metadata = {
  title: 'Тихий ход — орбитальные контракты',
  description:
    'Три тактические операции на орбитальных станциях: обходите патрули, отвлекайте охрану, отключайте камеры и выносите цель. Одиночная мини-игра на русском, без таймера и регистрации.',
  robots: { index: false, follow: false },
};
export default function QuietStepPage() {
  return <QuietStep />;
}
