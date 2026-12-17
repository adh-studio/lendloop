import { clerkMiddleware } from "@clerk/nextjs/server";

// Clerk only needs the middleware to attach the session. Access control is
// not path-based here: signed-out visitors get a sign-in prompt from
// <UserGate>, and every Convex function checks identity and permissions
// itself, which is where the data actually lives.
export default clerkMiddleware();

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
