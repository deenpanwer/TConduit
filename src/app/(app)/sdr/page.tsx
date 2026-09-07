import { Metadata } from "next";
import { SDRCockpit } from "@/components/sdr/sdr-cockpit";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Outbound SDR | Trac AI",
  description: "Outbound SDR Cockpit with AI Research and personalized call openers.",
};

export default function SDRPage() {
  return <SDRCockpit />;
}
