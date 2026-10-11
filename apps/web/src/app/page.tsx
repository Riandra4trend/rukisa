import type { Metadata } from "next";
import { Landing } from "@/features/landing/Landing";

export const metadata: Metadata = {
  title: { absolute: "Rukisa · Kenangan pernikahan dari sudut pandang tamu" },
  description:
    "Kumpulkan foto dari tamu pernikahan tanpa aplikasi dan tanpa akun. File asli masuk ke galeri pribadi pasangan.",
};

export default function Home() {
  return <Landing />;
}
