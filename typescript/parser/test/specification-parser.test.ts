import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { memoryReader } from "../deterministic-reader.ts";
import { DeterministicParser } from "../parser/specification-parser.ts";

describe("DeterministicParser", () => {
  it("returns types, datasource, service, and route objects", async () => {
    const spec = await DeterministicParser(
      memoryReader({
        "types.yaml": `types:
  - user:
      tags: [datasource_type, view_type]
      inherits: set
      fields:
        - email:
            type: string
        - role_id:
            references: role.id
            type: integer
  - role:
      tags: [datasource_type]
      inherits: set
      fields:
        - code:
            type: string
`,
        "datasource.yaml": `includes:
  - types:
      filter: tag == "datasource_type"
types:
  - user:
      fields:
        - email:
            is_unique: true
  - role: {}
`,
        "services.yaml": `services:
  - users:
      tags: [crud_service]
      types: [user]
      methods:
        - get_by_email:
            input: string
            output: user[]
`,
        "routes.yaml": `includes:
  - types:
      filter: tag == "view_type"
routes: []
`,
      }),
    ).parse({});
    const user = spec.expandedTypes.find((t) => t.name === "user");
    assert.equal(user?.fields.find((f) => f.name === "role_id")?.type, "integer");
    assert.ok(spec.types.some((t) => t.name === "user"));
    assert.ok(spec.datasource.some((t) => t.name === "user"));
    assert.ok(spec.services.services.some((g) => g.name === "users"));
    assert.equal(spec.routes.customs[0]?.name, "getHealth");
    assert.ok(spec.routes.candidates.some((c) => c.name === "user"));
  });
});
