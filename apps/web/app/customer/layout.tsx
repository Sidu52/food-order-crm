import type { ReactNode } from "react";
import { CustomerCartProvider } from "@/components/customer/CustomerCartProvider";

export default function CustomerLayout({ children }: { children: ReactNode }) {
  return <CustomerCartProvider>{children}</CustomerCartProvider>;
}
