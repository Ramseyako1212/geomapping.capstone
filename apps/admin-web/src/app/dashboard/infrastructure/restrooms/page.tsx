import { redirect } from "next/navigation";

export default function PublicRestroomsRedirect() {
  redirect("/dashboard/infrastructure?tab=restroom");
}
