import { requireAdminArea } from "@/lib/auth/current";
import StaffBar from "../StaffBar";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireAdminArea();
  return (
    <>
      <StaffBar viewer={viewer} />
      {children}
    </>
  );
}
