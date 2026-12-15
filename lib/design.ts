export type DesignId = "a" | "b" | "c";

export function designFrom(value: unknown): DesignId {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === "b" || raw === "c") return raw;
  return "a";
}

export function withDesign(path: string, design: DesignId, explicit = false): string {
  const [base, query = ""] = path.split("?");
  const params = new URLSearchParams(query);
  if (design === "a" && !explicit) params.delete("design");
  else params.set("design", design);
  const next = params.toString();
  return next ? `${base}?${next}` : base;
}
