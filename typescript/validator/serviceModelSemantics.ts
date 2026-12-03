import { asRecord } from "./yamlPositions.ts";
import type { SpecValidationResult } from "./types.ts";
import type { ParsedYaml } from "./SpecValidator.ts";
import { pushUnique, specErr } from "./semanticsUtil.ts";

type Named = { name: string; rec: Record<string, unknown>; path: string };

const namedServices = (data: unknown): Named[] => {
  const services = asRecord(data)?.services;
  if (!Array.isArray(services)) return [];
  const out: Named[] = [];
  services.forEach((entry, i) => {
    const rec = asRecord(entry);
    if (!rec) return;
    const name = Object.keys(rec)[0];
    if (name === undefined) return;
    const body = asRecord(rec[name]);
    if (!body) return;
    out.push({ name, rec: body, path: `/services/${i}/${name}` });
  });
  return out;
};

const flattenParent = (
  name: string,
  byName: Map<string, Named>,
  stack: string[],
): { error: string } | undefined => {
  if (stack.includes(name)) {
    return { error: `circular service inherit: ${[...stack, name].join(" -> ")}` };
  }
  const named = byName.get(name);
  if (named === undefined) {
    return { error: `unknown service '${name}'` };
  }
  const parent =
    typeof named.rec.inherits === "string" ? named.rec.inherits : undefined;
  if (parent === undefined) return undefined;
  if (parent === name) {
    return { error: `service '${name}' inherits itself` };
  }
  return flattenParent(parent, byName, [...stack, name]);
};

export function checkServiceModel(parsed: ParsedYaml): SpecValidationResult {
  const errors: SpecValidationResult["errors"] = [];
  const listed = namedServices(parsed.data);
  const seen = new Set<string>();
  const byName = new Map(listed.map((s) => [s.name, s]));

  for (const svc of listed) {
    pushUnique(
      seen,
      svc.name,
      errors,
      parsed,
      svc.path,
      `duplicate service '${svc.name}'`,
    );
    if (typeof svc.rec.inherits !== "string") continue;
    const parent = svc.rec.inherits;
    if (!byName.has(parent)) {
      errors.push(
        specErr(
          parsed,
          `${svc.path}/inherits`,
          `unknown parent service '${parent}'`,
        ),
      );
      continue;
    }
    const cycle = flattenParent(svc.name, byName, []);
    if (cycle !== undefined) {
      errors.push(specErr(parsed, `${svc.path}/inherits`, cycle.error));
    }
  }
  return errors.length === 0
    ? { valid: true, errors: [] }
    : { valid: false, errors };
}
