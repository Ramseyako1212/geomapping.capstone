import { redirect } from "next/navigation";

export default function VendoMachinesRedirect() {
  redirect("/dashboard/infrastructure?tab=vendo");
}
