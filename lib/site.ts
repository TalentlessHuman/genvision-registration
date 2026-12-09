// Safe to import from both server and client code.
// Public address of the main Genvision site (React app + API). Set NEXT_PUBLIC_MAIN_SITE_URL to change it.
export const MAIN_SITE = (process.env.NEXT_PUBLIC_MAIN_SITE_URL || "https://genvision2027.onrender.com").replace(/\/+$/, "");
export const MAIN_PORTAL_API = `${MAIN_SITE}/api/portal`;
// Public website for visitors (the plain HTML copy hosted by IIT Bombay). Set NEXT_PUBLIC_PUBLIC_SITE_URL to change it.
export const PUBLIC_SITE = (process.env.NEXT_PUBLIC_PUBLIC_SITE_URL || "https://www.bio.iitb.ac.in/genvision").replace(/\/+$/, "") + "/";
