import type { Metadata } from "next";
import FrontierCommand from "@/components/FrontierCommand/FrontierCommand";
export const metadata: Metadata = {
  title: "Дальний рубеж — командование экспедицией / RTS RPG",
  description:
    "Одиночная космическая RTS/RPG: семь звёздных систем, тактический флот, наземные базы и развитие командира. Первая самостоятельная кампания в духе Elite Dangerous. На русском языке.",
  robots: { index: false, follow: false },
};
export default function FrontierCommandPage() {
  return <FrontierCommand />;
}
