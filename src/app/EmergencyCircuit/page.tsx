import type { Metadata } from "next";
import EmergencyCircuit from "@/components/EmergencyCircuit/EmergencyCircuit";
export const metadata: Metadata = {
  title: "Аварийный контур — инженерная головоломка",
  description:
    "Восстановите питание орбитальной станции: поворачивайте силовые модули, изолируйте пробои и распределяйте мощность реактора. 104 уровня, диоды, реле и парные передатчики, без таймера и регистрации. На русском языке.",
  robots: { index: false, follow: false },
};
export default function EmergencyCircuitPage() {
  return <EmergencyCircuit />;
}
