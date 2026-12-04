import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Sprintline — Sprint health",
  description: "A focused Jira sprint health dashboard for delivery teams.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
