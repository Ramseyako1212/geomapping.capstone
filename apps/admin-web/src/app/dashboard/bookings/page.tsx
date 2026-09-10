import { redirect } from "next/navigation";

export default function BookingLogsRedirect() {
  redirect("/dashboard/logs?tab=bookings");
}
