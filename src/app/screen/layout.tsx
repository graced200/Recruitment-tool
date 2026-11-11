import { requireViewer } from "@/lib/auth/current";
import StaffBar from "../StaffBar";

export default async function ScreenLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireViewer();
  return (
    <>
      <StaffBar viewer={viewer} />
      {children}
    </>
  );
}
