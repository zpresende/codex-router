import { z } from "zod";
import { RouterError } from "./decision";
import { config, hooks, routerHooks } from "./installation";

const text = z.string().trim().min(1);
const options = {
  timeout: z.int().nonnegative().nullish(),
  statusMessage: z.string().nullish(),
  additionalContextLimit: z.int().nonnegative().nullish(),
};
const handler = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("command"),
    command: text,
    async: z.boolean().optional(),
    ...options,
  }),
  z.object({
    type: z.literal("mcp_tool"),
    server: text,
    tool: text,
    input: z.record(z.string(), z.unknown()).optional(),
    ...options,
  }),
  z.object({ type: z.enum(["prompt", "agent"]) }),
]);
const events = z.record(
  z.string(),
  z.array(
    z.object({
      matcher: z.string().nullish(),
      hooks: z.array(handler),
    }),
  ),
);
// Codex skips the entire file on unknown top-level keys, including $schema.
const file = z.strictObject({ description: z.string().nullish(), hooks: events.optional() });

function invalid(path: string) {
  return new RouterError(
    `Invalid ${path}. Check the hook events, groups and commands before retrying.`,
  );
}

// Reject recognizable router calls even in a wrapper command or the wrong event.
// Never quote arbitrary commands, matchers or parser errors in diagnostics.
function hasRouterCommand(groups: z.infer<typeof events>) {
  for (const list of Object.values(groups)) {
    for (const group of list) {
      for (const entry of group.hooks) {
        if (
          entry.type === "command" &&
          /\bcodex-router["']?\s+["']?(hook|observe)\b/.test(entry.command)
        )
          return true;
      }
    }
  }
  return false;
}

function checkExisting(groups: z.infer<typeof events>, path: string) {
  if (hasRouterCommand(groups))
    throw new RouterError(
      `Existing Codex Router command in ${path}. Check /hooks and resolve the duplicate before retrying.`,
    );
  return Boolean(groups.UserPromptSubmit?.some((group) => group.hooks.length));
}

function inlineGroups(input: unknown) {
  const parsed = events.safeParse(input);
  if (!parsed.success) throw invalid(config);
  return parsed.data;
}

export function checkInlineHooks(input: unknown) {
  return input !== undefined && checkExisting(inlineGroups(input), config);
}

// A partial revert can leave only one command in a shared or edited file.
export function hasOrphanHook(raw: string | null, toml: string | null) {
  if (raw !== null && hasRouterCommand(parse(raw).groups ?? {})) return true;
  if (toml === null) return false;
  try {
    const parsed = Bun.TOML.parse(toml);
    return "hooks" in parsed && hasRouterCommand(inlineGroups(parsed.hooks));
  } catch {
    throw invalid(config);
  }
}

type Event = keyof typeof routerHooks;

// JSON.parse validates syntax. Locate closing delimiters in the original text so
// appending a group preserves order, escapes, large integers and formatting.
// Reject duplicate keys (including escaped spellings) at every nesting level.
function locations(raw: string) {
  const stack: { key: string; start: number; keys: Set<string> }[] = [];
  const owned = new Map<Event, number>();
  const ends = new Map<string, number>();
  for (const token of raw.matchAll(/"(?:\\.|[^"\\])*"\s*:|"(?:\\.|[^"\\])*"|[{}[\]]/g)) {
    const part = token[0];
    const current = stack.at(-1);
    if (part === "{" || part === "[") {
      stack.push({ key: "", start: token.index, keys: new Set() });
    } else if (part === "}" || part === "]") {
      stack.pop();
      if (!stack.length) ends.set("", token.index);
      else if (stack[0]?.key === "hooks") {
        if (stack.length === 1) ends.set("hooks", token.index);
        const event = stack[1]?.key;
        if (stack.length === 2) ends.set("hooks." + event, token.index);
        if (
          stack.length === 3 &&
          current &&
          (event === "UserPromptSubmit" || event === "PostModelRequest") &&
          raw.slice(current.start, token.index + 1) === fragments(event).group
        ) {
          owned.set(event, current.start);
        }
      }
    } else if (current && part.endsWith(":")) {
      const key: string = JSON.parse(part.slice(0, -1));
      if (current.keys.has(key)) throw invalid(hooks);
      current.keys.add(key);
      current.key = key;
    }
  }
  return { ends, owned };
}

function parse(raw: string) {
  try {
    const data = file.parse(JSON.parse(raw));
    return { groups: data.hooks, ...locations(raw), empty: !Object.keys(data).length };
  } catch {
    throw invalid(hooks);
  }
}

export function checkJsonHooks(raw: string | null) {
  return raw !== null && checkExisting(parse(raw).groups ?? {}, hooks);
}

// Distinct spacing in generated containers lets removal distinguish an array
// or object we created from an existing empty one. No user content is backed
// up in the manifest, which also makes removal work in another clone.
function fragments(event: Event) {
  const group = JSON.stringify(routerHooks[event][0]);
  const member = `"${event}": [ ${group} ]`;
  return { group, member, container: `"hooks": { ${member} }` };
}

function append(raw: string, event: Event) {
  const { groups, ends, empty } = parse(raw);
  const list = groups?.[event];
  const { group, member, container } = fragments(event);
  const end = ends.get(list ? "hooks." + event : groups ? "hooks" : "");
  if (end === undefined) throw invalid(hooks);
  const nonempty = list ? list.length : groups ? Object.keys(groups).length : !empty;
  const fragment = list ? group : groups ? member : container;
  if (!nonempty) return raw.slice(0, end) + fragment + raw.slice(end);
  const before = raw.slice(0, end).trimEnd();
  const indent = raw.slice(before.length, end);
  const separator = indent.includes("\n") ? indent + "  " : " ";
  return before + "," + separator + fragment + raw.slice(before.length);
}

export function addSubmission(raw: string) {
  return append(raw, "UserPromptSubmit");
}

function edited() {
  return new RouterError(
    "Missing or edited router group in .codex/hooks.json. Restore the generated group before retrying.",
  );
}

function strip(raw: string, event: Event) {
  const { group, member, container } = fragments(event);
  // Match a whole, unconditional group in its original event. A matching
  // command nested under another matcher or alongside other handlers is unsafe.
  const start = parse(raw).owned.get(event);
  if (start === undefined) throw edited();
  for (const fragment of [container, member, group]) {
    const at = start - fragment.indexOf(group);
    if (at < 0 || !raw.startsWith(fragment, at)) continue;
    let before = raw.slice(0, at);
    let after = raw.slice(at + fragment.length);
    if (/,\s*$/.test(before)) before = before.replace(/,\s*$/, "");
    else after = after.replace(/^(\s*),/, "$1");
    return before + after;
  }
  throw edited();
}

export function withoutRouterHooks(raw: string, execution: boolean) {
  const base = strip(execution ? strip(raw, "PostModelRequest") : raw, "UserPromptSubmit");
  return { base, prompt: checkJsonHooks(base) };
}

// Keep submission hooks in their current positions even if someone added
// another hook after installation. Codex uses group indices in hook IDs.
export function changeObserver(raw: string, enabled: boolean) {
  withoutRouterHooks(raw, !enabled);
  return enabled ? append(raw, "PostModelRequest") : strip(raw, "PostModelRequest");
}
