import PDFDocument from "pdfkit";
import type { ResumeDocument } from "../../shared/types";

const PAGE_MARGIN = 48;
const CONTENT_WIDTH = 612 - PAGE_MARGIN * 2;
const BOTTOM_Y = 792 - PAGE_MARGIN;

export function renderResumePdf(resume: ResumeDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    const doc = new PDFDocument({
      size: "LETTER",
      margins: { top: 42, right: PAGE_MARGIN, bottom: 42, left: PAGE_MARGIN },
      info: {
        Title: resume.title,
        Author: resume.content.name,
        Subject: resume.targetRole ?? resume.kind,
      },
    });

    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    drawHeader(doc, resume);

    drawSectionTitle(doc, "Summary");
    doc.font("Helvetica").fontSize(9.5).fillColor("#2b2b2b");
    doc.text(clean(resume.content.summary), PAGE_MARGIN, doc.y, {
      width: CONTENT_WIDTH,
      lineGap: 1.5,
    });

    if (resume.content.skills.length) {
      drawSectionTitle(doc, "Skills");
      doc.font("Helvetica").fontSize(9.2).fillColor("#2b2b2b");
      doc.text(resume.content.skills.map((skill) => clean(skill.text)).join("  |  "), PAGE_MARGIN, doc.y, {
        width: CONTENT_WIDTH,
        lineGap: 1,
      });
    }

    if (resume.content.experience.length) {
      drawSectionTitle(doc, "Experience");
      for (const block of resume.content.experience) {
        drawExperienceBlock(doc, block.role, block.bullets.map((bullet) => bullet.text));
      }
    }

    if (resume.content.education.length) {
      drawSectionTitle(doc, "Education");
      for (const education of resume.content.education) {
        drawEducationLine(
          doc,
          education.title,
          education.org,
          education.dateRange,
          education.description,
        );
      }
    }

    doc.end();
  });
}

function drawHeader(doc: PDFKit.PDFDocument, resume: ResumeDocument) {
  doc.font("Helvetica-Bold").fontSize(18).fillColor("#111111");
  doc.text(clean(resume.content.name || "Resume"), PAGE_MARGIN, doc.y, {
    width: CONTENT_WIDTH,
    align: "center",
  });
  if (resume.content.headline) {
    doc.moveDown(0.18);
    doc.font("Helvetica").fontSize(9.5).fillColor("#444444");
    doc.text(clean(resume.content.headline), PAGE_MARGIN, doc.y, {
      width: CONTENT_WIDTH,
      align: "center",
    });
  }
  const contactLine = [
    resume.content.location,
    ...resume.content.links.map((link) => `${link.label}: ${link.url}`),
  ]
    .map((part) => clean(part ?? ""))
    .filter(Boolean)
    .join("  |  ");
  if (contactLine) {
    doc.moveDown(0.18);
    doc.font("Helvetica").fontSize(8.6).fillColor("#555555");
    doc.text(contactLine, PAGE_MARGIN, doc.y, {
      width: CONTENT_WIDTH,
      align: "center",
    });
  }
  doc.moveDown(0.5);
  doc
    .strokeColor("#222222")
    .lineWidth(0.75)
    .moveTo(PAGE_MARGIN, doc.y)
    .lineTo(PAGE_MARGIN + CONTENT_WIDTH, doc.y)
    .stroke();
  doc.moveDown(0.6);
}

function drawSectionTitle(doc: PDFKit.PDFDocument, title: string) {
  ensureSpace(doc, 42);
  doc.moveDown(0.75);
  doc.font("Helvetica-Bold").fontSize(10.5).fillColor("#111111");
  doc.text(title.toUpperCase(), PAGE_MARGIN, doc.y, {
    width: CONTENT_WIDTH,
    characterSpacing: 0.3,
  });
  doc
    .strokeColor("#888888")
    .lineWidth(0.4)
    .moveTo(PAGE_MARGIN, doc.y + 2)
    .lineTo(PAGE_MARGIN + CONTENT_WIDTH, doc.y + 2)
    .stroke();
  doc.moveDown(0.45);
}

function drawExperienceBlock(doc: PDFKit.PDFDocument, role: string, bullets: string[]) {
  ensureSpace(doc, 54);
  doc.font("Helvetica-Bold").fontSize(9.8).fillColor("#111111");
  doc.text(clean(role), PAGE_MARGIN, doc.y, { width: CONTENT_WIDTH });
  doc.moveDown(0.2);

  doc.font("Helvetica").fontSize(9.2).fillColor("#2b2b2b");
  for (const bullet of bullets) {
    drawBullet(doc, clean(bullet));
  }
  doc.moveDown(0.25);
}

function drawEducationLine(
  doc: PDFKit.PDFDocument,
  title: string,
  org: string,
  dateRange?: string,
  description?: string,
) {
  ensureSpace(doc, 42);
  doc.font("Helvetica-Bold").fontSize(9.6).fillColor("#111111");
  const heading = [clean(title), clean(org)].filter(Boolean).join(", ");
  const y = doc.y;
  doc.text(heading, PAGE_MARGIN, y, { width: CONTENT_WIDTH - 118 });
  if (dateRange) {
    doc.font("Helvetica").fontSize(8.8).fillColor("#444444");
    doc.text(clean(dateRange), PAGE_MARGIN + CONTENT_WIDTH - 110, y, { width: 110, align: "right" });
  }
  if (description) {
    doc.moveDown(0.15);
    doc.font("Helvetica").fontSize(9).fillColor("#2b2b2b");
    doc.text(clean(description), PAGE_MARGIN, doc.y, { width: CONTENT_WIDTH, lineGap: 1 });
  }
  doc.moveDown(0.3);
}

function drawBullet(doc: PDFKit.PDFDocument, text: string) {
  ensureSpace(doc, 30);
  const y = doc.y;
  doc.text("-", PAGE_MARGIN + 8, y, { width: 8, continued: false });
  doc.text(text, PAGE_MARGIN + 22, y, {
    width: CONTENT_WIDTH - 22,
    lineGap: 1.1,
  });
  doc.moveDown(0.18);
}

function ensureSpace(doc: PDFKit.PDFDocument, points: number) {
  if (doc.y + points > BOTTOM_Y) {
    doc.addPage();
  }
}

function clean(value: string) {
  return value
    .replace(/[‐‑‒–—―]/g, "-")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}
