import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { memoryReader } from "../deterministic-reader.ts";
import { DeterministicParser } from "../parser/specification-parser.ts";

const parse = (files: Record<string, string>) =>
  DeterministicParser(memoryReader(files)).parse({});

describe("parse services.yaml", () => {
  it("parses crud_service methods and custom_service class", async () => {
    const spec = await parse({
      "types.yaml": `types:
  - user:
      tags: [datasource_type, view_type]
      inherits: set
      fields:
        - email:
            type: string
`,
      "datasource.yaml": `types:
  - user:
      fields:
        - email:
            is_unique: true
`,
      "services.yaml": `services:
  - users:
      tags: [crud_service]
      types: [user]
      methods:
        - get_by_email:
            input: string
            output: user[]
  - health_check:
      tags: [custom_service]
      class: HealthCheckService
      module: ./services/health
      description: Liveness
`,
      "routes.yaml": `routes:
  - custom_get:
      path: /api/health
      method: GET
      service: HealthCheckService
      function: check
`,
    });
    const users = spec.services.services.find((s) => s.name === "users");
    assert.equal(users?.tags[0], "crud_service");
    assert.deepEqual(users?.types, ["user"]);
    assert.deepEqual(users?.methods, [
      { name: "get_by_email", input: "string", output: "user[]" },
    ]);
    const health = spec.services.services.find(
      (s) => s.class === "HealthCheckService",
    );
    assert.equal(health?.module, "./services/health");
  });

  it("flattens inherited methods and types", async () => {
    const spec = await parse({
      "types.yaml": `types:
  - contact:
      tags: [datasource_type]
      inherits: set
      fields:
        - lastname:
            type: string
`,
      "service_base.yaml": `version: 1.0.0
services:
  - party:
      tags: [crud_service]
      types: [contact]
      methods:
        - get_by_lastname:
            input: string
            output: contact[]
`,
      "services.yaml": `includes:
  - services: service_base.yaml
services:
  - contacts:
      tags: [crud_service]
      inherits: party
      methods:
        - update_by:
            input: contact
            output: contact
`,
    });
    const contacts = spec.services.services.find((s) => s.name === "contacts");
    assert.deepEqual(contacts?.types, ["contact"]);
    assert.deepEqual(
      contacts?.methods.map((m) => m.name),
      ["get_by_lastname", "update_by"],
    );
  });
});
