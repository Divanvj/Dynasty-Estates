import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Two-step sign-in",
  robots: { index: false, follow: false },
};

export default function TwoStepLayout({ children }: { children: React.ReactNode }) {
  return children;
}
