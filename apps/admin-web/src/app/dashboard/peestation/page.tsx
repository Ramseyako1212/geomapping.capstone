import { redirect } from "next/navigation";

export default function PeeStationRedirect() {
  redirect("/dashboard/infrastructure?tab=restroom");
}
