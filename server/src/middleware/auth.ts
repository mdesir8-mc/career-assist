import type { NextFunction, Request, Response } from "express";

// v1 is single-user (just me), so auth is a no-op stub. When multi-user lands,
// port the JWT + cookie middleware from window-shopping (server/src/middleware/auth.ts).
export function requireAuth(_req: Request, _res: Response, next: NextFunction) {
  next();
}
