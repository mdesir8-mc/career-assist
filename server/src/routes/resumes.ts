import { Router } from "express";
import {
  generateGeneralResume,
  generateTailoredResume,
  getResumeDocument,
  getResumeDocumentForListing,
  listResumeDocuments,
  resumeFilename,
  updateResumeDocument,
} from "../services/resumes";
import { renderResumePdf } from "../services/resume-pdf";
import { HttpError } from "../utils/http";

const router = Router();

router.get("/", async (_req, res, next) => {
  try {
    res.json(await listResumeDocuments());
  } catch (e) {
    next(e);
  }
});

router.get("/listings/:listingId", async (req, res, next) => {
  try {
    res.json(await getResumeDocumentForListing(req.params.listingId));
  } catch (e) {
    next(e);
  }
});

router.post("/general/generate", async (_req, res, next) => {
  try {
    res.status(201).json(await generateGeneralResume());
  } catch (e) {
    next(e);
  }
});

router.post("/listings/:listingId/generate", async (req, res, next) => {
  try {
    res.status(201).json(await generateTailoredResume(req.params.listingId));
  } catch (e) {
    next(e);
  }
});

router.patch("/:id", async (req, res, next) => {
  try {
    res.json(await updateResumeDocument(req.params.id, req.body));
  } catch (e) {
    next(e);
  }
});

router.get("/:id/download.pdf", async (req, res, next) => {
  try {
    const resume = await getResumeDocument(req.params.id);
    if (!resume) throw new HttpError(404, "resume not found");

    const pdf = await renderResumePdf(resume);
    res.attachment(resumeFilename(resume));
    res.type("application/pdf").send(pdf);
  } catch (e) {
    next(e);
  }
});

export default router;
