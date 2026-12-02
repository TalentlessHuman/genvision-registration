// Safe to import from both server and client code.
// Public address of the main Genvision site (React app + API). Set NEXT_PUBLIC_MAIN_SITE_URL to change it.
export const MAIN_SITE = (process.env.NEXT_PUBLIC_MAIN_SITE_URL || "https://genvision2027.onrender.com").replace(/\/+$/, "");
export const MAIN_PORTAL_API = `${MAIN_SITE}/api/portal`;
