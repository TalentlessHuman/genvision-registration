import "./globals.css";
import type { Metadata, Viewport } from "next";
export const metadata: Metadata = {
  title: "Genvision | Registration",
  description: "Sign up for Genvision 2027",
  icons: {
    icon: "https://res.cloudinary.com/nlzahcrj/image/upload/c_fill,w_64,h_64/v1796512705/genvision2027/zwp3pauafpay79ouwiux.png",
    apple: "https://res.cloudinary.com/nlzahcrj/image/upload/c_fill,w_180,h_180/v1796512705/genvision2027/zwp3pauafpay79ouwiux.png"
  }
};
export const viewport: Viewport = { themeColor: "#052b26" };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en">
    <head>
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
      <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Gelasio:wght@500;600;700&family=Courier+Prime:wght@400;700&family=Special+Elite&display=swap" rel="stylesheet" />
    </head>
    <body>{children}</body>
  </html>;
}
