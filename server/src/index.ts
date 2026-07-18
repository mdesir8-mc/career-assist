import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import profileRoutes from "./routes/profile";
import listingRoutes from "./routes/listings";
import matchRoutes from "./routes/matches";
import actionRoutes from "./routes/actions";
import resumeRoutes from "./routes/resumes";
import jobRoutes from "./routes/jobs";
import { requireAuth } from "./middleware/auth";
import { errorHandler } from "./utils/http";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(helmet());
  app.use(cors({ origin: process.env.APP_BASE_URL, credentials: true }));
  app.use(express.json());
  app.use(cookieParser());

  app.get("/api/health", (_req, res) => res.json({ ok: true }));
  app.use("/api/jobs", jobRoutes);
  app.use(requireAuth);
  app.use("/api/profile", profileRoutes);
  app.use("/api/listings", listingRoutes);
  app.use("/api/matches", matchRoutes);
  app.use("/api/actions", actionRoutes);
  app.use("/api/resumes", resumeRoutes);

  app.use(errorHandler);
  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT ?? 3000);
  createApp().listen(port, () => console.log(`career-assist api on :${port}`));
}
