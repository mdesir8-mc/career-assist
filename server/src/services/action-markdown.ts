import type { ActionType } from "../../shared/types";

type ActionForMarkdown = {
  type: string;
  payload: unknown;
  createdAt: Date;
  listing: {
    title: string;
    company: string;
    location?: string | null;
    url: string;
  };
};

const ACTION_LABELS: Record<ActionType, string> = {
  resume: "Resume",
  cover: "Cover",
  quest: "Quest",
  next_step: "Next step",
};

const ACTION_TYPES: ActionType[] = ["resume", "cover", "quest", "next_step"];

const FILE_DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "long",
  day: "numeric",
});

export function actionToMarkdown(action: ActionForMarkdown) {
  const actionType = ACTION_TYPES.includes(action.type as ActionType)
    ? (action.type as ActionType)
    : undefined;
  const label = actionType ? ACTION_LABELS[actionType] : "Action";
  const listing = action.listing;

  return [
    `# ${label} Draft`,
    "",
    `Role: ${listing.title}`,
    `Company: ${listing.company}`,
    ...(listing.location ? [`Location: ${listing.location}`] : []),
    `Generated: ${FILE_DATE_FORMAT.format(action.createdAt)}`,
    `Listing: ${listing.url}`,
    "",
    actionPayloadToMarkdown(action.payload, actionType),
    "",
  ].join("\n");
}

export function actionFilename(action: ActionForMarkdown) {
  const actionType = ACTION_TYPES.includes(action.type as ActionType)
    ? (action.type as ActionType)
    : undefined;
  const parts = [
    slugFilePart(action.listing.company),
    slugFilePart(action.listing.title),
    slugFilePart(actionType ? ACTION_LABELS[actionType] : "action"),
  ].filter(Boolean);
  return `${parts.join("-") || "career-action"}.md`;
}

function actionPayloadToMarkdown(payloadValue: unknown, actionType?: ActionType) {
  const payload = isRecord(payloadValue) ? payloadValue : {};

  if (actionType === "resume") {
    const summary = typeof payload.summary === "string" ? cleanMarkdownText(payload.summary) : "";
    const bullets = stringArray(payload.bullets).map(cleanMarkdownText).filter(Boolean);
    return [
      summary ? `## Summary\n\n${summary}` : "",
      bullets.length ? `## Selected Bullets\n\n${markdownList(bullets)}` : "",
    ]
      .filter(Boolean)
      .join("\n\n") || markdownFallback(payloadValue);
  }

  if (actionType === "cover") {
    const body = typeof payload.body === "string" ? cleanMarkdownText(payload.body) : "";
    return body ? `## Draft\n\n${body}` : markdownFallback(payloadValue);
  }

  if (actionType === "quest") {
    const gap = typeof payload.gap === "string" ? cleanMarkdownText(payload.gap) : "";
    const plan = stringArray(payload.plan).map(cleanMarkdownText).filter(Boolean);
    return [
      gap ? `## Gap\n\n${gap}` : "",
      plan.length ? `## Plan\n\n${markdownNumberedList(plan)}` : "",
    ]
      .filter(Boolean)
      .join("\n\n") || markdownFallback(payloadValue);
  }

  if (actionType === "next_step") {
    const step = typeof payload.step === "string" ? cleanMarkdownText(payload.step) : "";
    const why = typeof payload.why === "string" ? cleanMarkdownText(payload.why) : "";
    return [
      step ? `## Next Step\n\n${step}` : "",
      why ? `## Why\n\n${why}` : "",
    ]
      .filter(Boolean)
      .join("\n\n") || markdownFallback(payloadValue);
  }

  return markdownFallback(payloadValue);
}

function slugFilePart(value: string) {
  return value
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 56);
}

function markdownList(items: string[]) {
  return items.map((item) => `- ${item.replace(/\n/g, "\n  ")}`).join("\n");
}

function markdownNumberedList(items: string[]) {
  return items.map((item, index) => `${index + 1}. ${item.replace(/\n/g, "\n   ")}`).join("\n");
}

function cleanMarkdownText(value: string) {
  return value.replace(/\r\n/g, "\n").trim();
}

function markdownFallback(payload: unknown) {
  return `\`\`\`json\n${JSON.stringify(payload ?? null, null, 2)}\n\`\`\``;
}

function stringArray(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
