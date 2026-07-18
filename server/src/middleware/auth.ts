import { timingSafeEqual } from "crypto";
import type { NextFunction, Request, Response } from "express";

// v1 is single-user. Basic Auth is enough for the private data routes, and the
// middleware no-ops in local/dev unless both env vars are configured.
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const expectedUser = process.env.AUTH_USER;
  const expectedPassword = process.env.AUTH_PASSWORD;
  if (!expectedUser || !expectedPassword) {
    next();
    return;
  }

  const credentials = parseBasicAuth(req.header("authorization"));
  const isValid =
    credentials &&
    safeEqual(credentials.username, expectedUser) &&
    safeEqual(credentials.password, expectedPassword);

  if (!isValid) {
    res.setHeader("WWW-Authenticate", 'Basic realm="Career Assist"');
    res.status(401).json({ error: "authentication required" });
    return;
  }

  next();
}

function parseBasicAuth(header: string | undefined) {
  if (!header) return null;
  const [scheme, token] = header.split(" ");
  if (scheme?.toLowerCase() !== "basic" || !token) return null;

  const decoded = Buffer.from(token, "base64").toString("utf8");
  const separator = decoded.indexOf(":");
  if (separator < 0) return null;

  return {
    username: decoded.slice(0, separator),
    password: decoded.slice(separator + 1),
  };
}

function safeEqual(actual: string, expected: string) {
  const actualBuffer = Buffer.from(actual);
  const expectedBuffer = Buffer.from(expected);
  return actualBuffer.length === expectedBuffer.length && timingSafeEqual(actualBuffer, expectedBuffer);
}
