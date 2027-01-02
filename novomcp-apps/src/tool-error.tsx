/**
 * Shows what went wrong when a tool call fails.
 *
 * Without this a viewer reads an error result as "no data" and falls back to
 * its own defaults, which invents a state the user was never in. The apps
 * server puts a readable message in the first content block and a JSON block
 * with the error code after it.
 */
export interface ToolErrorInfo {
  message: string;
  code?: string;
}

export function readToolError(toolResult: unknown): ToolErrorInfo | null {
  const result = toolResult as
    | { isError?: boolean; content?: { type?: string; text?: string }[] }
    | null
    | undefined;
  if (!result || typeof result !== "object" || !result.isError) return null;

  const blocks = (result.content ?? []).map((block) => block?.text).filter((t): t is string => !!t);
  let code: string | undefined;
  for (const text of blocks) {
    try {
      const parsed = JSON.parse(text);
      if (parsed?.error?.code) code = String(parsed.error.code);
    } catch {
      // The readable message, not JSON.
    }
  }
  const message = blocks.find((text) => {
    try {
      JSON.parse(text);
      return false;
    } catch {
      return true;
    }
  });
  return { message: message || "The tool call failed.", code };
}

export function ToolError({ error }: { error: ToolErrorInfo }) {
  return (
    <div className="panel" style={{ padding: 20 }}>
      <div
        style={{
          fontSize: 10,
          textTransform: "uppercase",
          letterSpacing: "0.06em",
          color: "var(--text-muted)",
          marginBottom: 8,
        }}
      >
        Not available
      </div>
      <div style={{ fontSize: 13, color: "var(--text)" }}>{error.message}</div>
      {error.code && (
        <div style={{ marginTop: 10, fontSize: 10, fontFamily: "var(--font-mono)", color: "var(--text-muted)" }}>
          {error.code}
        </div>
      )}
    </div>
  );
}
