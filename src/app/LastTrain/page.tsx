import type { Metadata } from 'next';
import LastTrain from '@/components/LastTrain/LastTrain';

export const metadata: Metadata = {
  title: 'Последний рейс — детектив в ночном экспрессе',
  description:
    'Осмотрите поезд, сопоставьте улики и показания и раскройте исчезновение пассажира. Одиночный детектив без таймера и регистрации. Первое дело на русском языке.',
  robots: { index: false, follow: false },
};

export default function LastTrainPage() {
  return <LastTrain />;
}
