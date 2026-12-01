import "./globals.css";
import type { Metadata } from "next";
export const metadata: Metadata = {
  title: "Genvision | Registration",
  description: "Sign up for Genvision 2027, on your own or with your team"
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
