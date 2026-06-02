import { redirect } from "next/navigation";

export default function PesoVendoRedirect() {
  redirect("/dashboard/infrastructure?tab=vendo");
}
