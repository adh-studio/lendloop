import { UserGate } from "@/components/UserGate";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return <UserGate>{children}</UserGate>;
}
