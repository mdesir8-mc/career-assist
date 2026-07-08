// Pull a JSON object out of an LLM text response. Models are told to return bare
// JSON, but occasionally wrap it in a ```json fence or add stray prose — strip the
// fence if present, else slice from the first `{` to the last `}`.
export function extractJson(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced) return fenced[1].trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("no JSON object in model response");
  return text.slice(start, end + 1);
}
