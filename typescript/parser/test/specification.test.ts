import assert from "node:assert/strict";
import { describe, it } from "vitest";
import {
  expandTypes,
  parseFieldType,
  primaryKeyColumn,
  uniqueLookupFields,
  type Type,
} from "../specification.ts";

const shaped = (
  name: string,
  fields: Type["fields"],
  extra: Partial<Type> = {},
): Type => ({
  name,
  tags: extra.tags ?? ["datasource_type"],
  kind: extra.kind ?? "shaped",
  fields,
  ...extra,
});

describe("specification helpers", () => {
  it("parses primitive and type-name field types", () => {
    assert.deepEqual(parseFieldType("string"), {
      kind: "primitive",
      base: "string",
      isArray: false,
      isMap: false,
    });
    assert.deepEqual(parseFieldType("role[]"), {
      kind: "type",
      base: "role",
      isArray: true,
      isMap: false,
    });
    assert.deepEqual(parseFieldType("settings{}"), {
      kind: "type",
      base: "settings",
      isArray: false,
      isMap: true,
    });
    assert.deepEqual(parseFieldType("user_summary"), {
      kind: "type",
      base: "user_summary",
      isArray: false,
      isMap: false,
    });
  });

  it("defaults primaryKeyColumn to id", () => {
    assert.equal(primaryKeyColumn(undefined), "id");
    assert.equal(
      primaryKeyColumn(undefined, shaped("user", [], { inherits: "set" })),
      "id",
    );
  });

  it("falls back to id when a type has no identity", () => {
    assert.equal(
      primaryKeyColumn(
        undefined,
        shaped("note", [
          {
            name: "body",
            type: "string",
            kind: "primitive",
            base: "string",
            isArray: false,
            isNullable: false,
          },
        ]),
      ),
      "id",
    );
  });

  it("takes primaryKeyColumn from is_id or ids", () => {
    assert.equal(
      primaryKeyColumn(
        undefined,
        shaped(
          "person",
          [
            {
              name: "code",
              type: "integer",
              kind: "primitive",
              base: "integer",
              isArray: false,
              isNullable: false,
              isId: true,
            },
          ],
          { inherits: "set" },
        ),
      ),
      "code",
    );
    assert.equal(
      primaryKeyColumn(
        undefined,
        shaped(
          "link",
          [
            {
              name: "left_id",
              type: "integer",
              kind: "primitive",
              base: "integer",
              isArray: false,
              isNullable: false,
            },
            {
              name: "right_id",
              type: "integer",
              kind: "primitive",
              base: "integer",
              isArray: false,
              isNullable: false,
            },
          ],
          { ids: ["left_id", "right_id"] },
        ),
      ),
      "left_id",
    );
  });

  it("includes authored identity fields in unique lookups", () => {
    const type = shaped(
      "person",
      [
        {
          name: "code",
          type: "integer",
          kind: "primitive",
          base: "integer",
          isArray: false,
          isNullable: false,
          isId: true,
        },
        {
          name: "email",
          type: "string",
          kind: "primitive",
          base: "string",
          isArray: false,
          isNullable: false,
          size: 256,
        },
      ],
      { inherits: "set" },
    );
    assert.deepEqual(
      uniqueLookupFields(type, {
        name: "person",
        fields: [{ name: "email", isUnique: true }],
        indexes: [],
        uniqueIndexFields: [],
      }),
      [
        { field: "code", type: "integer" },
        { field: "email", type: "string", size: 256 },
      ],
    );
  });

  it("collects unique lookup fields from the datasource overlay", () => {
    const type = shaped("user", [
      {
        name: "email",
        type: "string",
        kind: "primitive",
        base: "string",
        isArray: false,
        isNullable: false,
        size: 256,
      },
      {
        name: "code",
        type: "string",
        kind: "primitive",
        base: "string",
        isArray: false,
        isNullable: false,
      },
    ]);
    assert.deepEqual(
      uniqueLookupFields(type, {
        name: "user",
        fields: [{ name: "email", isUnique: true }],
        indexes: [],
        uniqueIndexFields: ["code"],
      }),
      [
        { field: "email", type: "string", size: 256 },
        { field: "code", type: "string" },
      ],
    );
  });

  it("throws when a unique overlay names a field that has no type", () => {
    const type = shaped("user", [
      {
        name: "email",
        type: "string",
        kind: "primitive",
        base: "string",
        isArray: false,
        isNullable: false,
        size: 256,
      },
    ]);
    assert.throws(
      () =>
        uniqueLookupFields(type, {
          name: "user",
          fields: [
            { name: "email", isUnique: true },
            { name: "missing", isUnique: true },
          ],
          indexes: [],
          uniqueIndexFields: ["email"],
        }),
      /user.missing has no type/,
    );
  });

  it("expands a union with no member list", () => {
    const expanded = expandTypes(
      [shaped("combo", [], { kind: "union" })],
    );
    assert.deepEqual(expanded[0]?.fields, []);
  });

  it("expands a union of unknown members to local fields only", () => {
    const expanded = expandTypes(
      [
        shaped("combo", [], {
          kind: "union",
          union: ["ghost"],
          fields: [
            {
              name: "extra",
              type: "string",
              kind: "primitive",
              base: "string",
              isArray: false,
              isNullable: false,
            },
          ],
        }),
      ],
    );
    assert.deepEqual(
      expanded[0]?.fields.map((f) => f.name),
      ["extra"],
    );
  });

  it("expands set inherit, mapping, and remove_fields", () => {
    const expanded = expandTypes(
      [
        shaped(
          "user",
          [
            {
              name: "email",
              type: "string",
              kind: "primitive",
              base: "string",
              isArray: false,
              isNullable: false,
            },
            {
              name: "bio",
              type: "string",
              kind: "primitive",
              base: "string",
              isArray: false,
              isNullable: true,
            },
          ],
          { kind: "inherit", inherits: "set" },
        ),
        shaped(
          "person",
          [
            {
              name: "display_name",
              type: "string",
              kind: "primitive",
              base: "string",
              isArray: false,
              isNullable: false,
            },
          ],
          {
            kind: "inherit",
            inherits: "user",
            tags: ["view_type"],
            removeFields: ["bio"],
          },
        ),
      ],
    );
    assert.deepEqual(
      expanded[0]?.fields.map((f) => f.name),
      ["id", "email", "bio"],
    );
    assert.deepEqual(
      expanded[1]?.fields.map((f) => f.name),
      ["id", "email", "display_name"],
    );
  });

  it("does not inject id when a set authors is_id or ids", () => {
    const expanded = expandTypes(
      [
        shaped(
          "person",
          [
            {
              name: "code",
              type: "integer",
              kind: "primitive",
              base: "integer",
              isArray: false,
              isNullable: false,
              isId: true,
            },
            {
              name: "email",
              type: "string",
              kind: "primitive",
              base: "string",
              isArray: false,
              isNullable: false,
            },
          ],
          { kind: "inherit", inherits: "set" },
        ),
        shaped(
          "link",
          [
            {
              name: "left_id",
              type: "integer",
              kind: "primitive",
              base: "integer",
              isArray: false,
              isNullable: false,
            },
            {
              name: "right_id",
              type: "integer",
              kind: "primitive",
              base: "integer",
              isArray: false,
              isNullable: false,
            },
          ],
          { kind: "inherit", inherits: "set", ids: ["left_id", "right_id"] },
        ),
      ],
    );
    assert.deepEqual(
      expanded[0]?.fields.map((f) => f.name),
      ["code", "email"],
    );
    assert.equal(expanded[0]?.fields[0]?.isId, true);
    assert.deepEqual(
      expanded[1]?.fields.map((f) => f.name),
      ["left_id", "right_id"],
    );
    assert.deepEqual(expanded[1]?.ids, ["left_id", "right_id"]);
  });

  it("does not copy ids from an unknown parent or an is_id parent", () => {
    const expanded = expandTypes(
      [
        shaped(
          "person",
          [
            {
              name: "code",
              type: "integer",
              kind: "primitive",
              base: "integer",
              isArray: false,
              isNullable: false,
              isId: true,
            },
          ],
          { kind: "inherit", inherits: "set" },
        ),
        shaped(
          "alias",
          [],
          { kind: "inherit", inherits: "person" },
        ),
        shaped("orphan", [], { kind: "inherit", inherits: "ghost" }),
      ],
    );
    assert.equal(expanded.find((t) => t.name === "alias")?.ids, undefined);
    assert.equal(expanded.find((t) => t.name === "orphan")?.ids, undefined);
  });

  it("inherits composite ids from the parent type", () => {
    const expanded = expandTypes(
      [
        shaped(
          "link",
          [
            {
              name: "left_id",
              type: "integer",
              kind: "primitive",
              base: "integer",
              isArray: false,
              isNullable: false,
            },
            {
              name: "right_id",
              type: "integer",
              kind: "primitive",
              base: "integer",
              isArray: false,
              isNullable: false,
            },
          ],
          { kind: "inherit", inherits: "set", ids: ["left_id", "right_id"] },
        ),
        shaped(
          "tagged_link",
          [
            {
              name: "tag",
              type: "string",
              kind: "primitive",
              base: "string",
              isArray: false,
              isNullable: false,
            },
          ],
          { kind: "inherit", inherits: "link" },
        ),
      ],
    );
    const tagged = expanded.find((t) => t.name === "tagged_link");
    assert.deepEqual(tagged?.ids, ["left_id", "right_id"]);
    assert.deepEqual(tagged?.fields.map((f) => f.name), [
      "left_id",
      "right_id",
      "tag",
    ]);
  });

  it("drops qualified remove_fields only from that inherit/union source", () => {
    const field = (
      name: string,
      extras: Partial<Type["fields"][number]> = {},
    ): Type["fields"][number] => ({
      name,
      type: "string",
      kind: "primitive",
      base: "string",
      isArray: false,
      isNullable: false,
      ...extras,
    });
    const expanded = expandTypes([
      shaped(
        "contacts_base",
        [
          field("id", { type: "integer", base: "integer", isId: true }),
          field("uuid", { type: "uuid", base: "uuid" }),
          field("email"),
        ],
        { kind: "inherit", inherits: "set" },
      ),
      shaped(
        "contact_source",
        [
          field("id", { type: "integer", base: "integer", isId: true }),
          field("uuid", { type: "uuid", base: "uuid" }),
          field("name"),
        ],
        { kind: "inherit", inherits: "set" },
      ),
      shaped("contact", [], {
        kind: "inherit",
        inherits: "contacts_base",
        union: ["contact_source"],
        mapping: { name: "contact_source_name" },
        removeFields: ["contact_source.id", "contact_source.uuid"],
        tags: ["view_type"],
      }),
    ]);
    assert.deepEqual(
      expanded.find((t) => t.name === "contact")?.fields.map((f) => f.name),
      ["id", "uuid", "email", "contact_source_name"],
    );
  });

  it("extracts and renames qualified fields from a multi-union", () => {
    const field = (
      name: string,
      extras: Partial<Type["fields"][number]> = {},
    ): Type["fields"][number] => ({
      name,
      type: "string",
      kind: "primitive",
      base: "string",
      isArray: false,
      isNullable: false,
      ...extras,
    });
    const expanded = expandTypes([
      shaped("contacts_base", [field("email")], {
        kind: "inherit",
        inherits: "set",
      }),
      shaped("contact_source", [field("name")], {
        kind: "inherit",
        inherits: "set",
      }),
      shaped("contact_type", [field("name")], {
        kind: "inherit",
        inherits: "set",
      }),
      shaped("contact", [], {
        kind: "inherit",
        inherits: "contacts_base",
        union: ["contact_source", "contact_type"],
        extract: ["contact_source.name", "contact_type.name"],
        mapping: {
          "contact_source.name": "contact_source_name",
          "contact_type.name": "contact_type_name",
        },
        tags: ["view_type"],
      }),
    ]);
    assert.deepEqual(
      expanded.find((t) => t.name === "contact")?.fields.map((f) => f.name),
      ["id", "email", "contact_source_name", "contact_type_name"],
    );
  });

  it("ignores bare extract entries and keeps unmentioned sources", () => {
    const field = (
      name: string,
    ): Type["fields"][number] => ({
      name,
      type: "string",
      kind: "primitive",
      base: "string",
      isArray: false,
      isNullable: false,
    });
    const expanded = expandTypes([
      shaped("user", [field("email"), field("bio")], {
        kind: "inherit",
        inherits: "set",
      }),
      shaped("person", [field("display_name")], {
        kind: "inherit",
        inherits: "user",
        extract: ["name", "user.email", "user.id"],
      }),
    ]);
    assert.deepEqual(
      expanded.find((t) => t.name === "person")?.fields.map((f) => f.name),
      ["id", "email", "display_name"],
    );
  });

  it("throws when composed field names collide", () => {
    const field = (
      name: string,
    ): Type["fields"][number] => ({
      name,
      type: "string",
      kind: "primitive",
      base: "string",
      isArray: false,
      isNullable: false,
    });
    assert.throws(
      () =>
        expandTypes([
          shaped("contact_source", [field("name")], {
            kind: "inherit",
            inherits: "set",
          }),
          shaped("contact_type", [field("name")], {
            kind: "inherit",
            inherits: "set",
          }),
          shaped("contact", [], {
            kind: "union",
            union: ["contact_source", "contact_type"],
            tags: ["view_type"],
          }),
        ]),
      /contact_source.id and contact_type.id collide on the composed shape of contact; use mapping or remove_fields and give new names/,
    );
  });

  it("flattens an owned dictionary as authored fields and omits the owner FK when nested", () => {
    const field = (
      name: string,
      extras: Partial<Type["fields"][number]> = {},
    ): Type["fields"][number] => ({
      name,
      type: "string",
      kind: "primitive",
      base: extras.type === "integer" ? "integer" : "string",
      isArray: false,
      isNullable: false,
      ...extras,
    });
    const expanded = expandTypes([
      shaped("file", [field("name")], { kind: "inherit", inherits: "set" }),
      shaped(
        "settings",
        [
          field("setting_id", {
            type: "integer",
            base: "integer",
            references: "file.id",
          }),
          field("key"),
          field("value"),
        ],
        { kind: "inherit", inherits: "dictionary" },
      ),
      shaped("file_view", [], {
        kind: "inherit",
        inherits: "file",
        union: ["settings"],
        tags: ["view_type"],
      }),
    ]);
    assert.deepEqual(
      expanded.find((t) => t.name === "settings")?.fields.map((f) => f.name),
      ["setting_id", "key", "value"],
    );
    assert.deepEqual(
      expanded.find((t) => t.name === "file_view")?.fields.map((f) => f.name),
      ["id", "name", "key", "value"],
    );
  });

  it("omits an owner FK that points at an inherited or composite identity", () => {
    const field = (
      name: string,
      extras: Partial<Type["fields"][number]> = {},
    ): Type["fields"][number] => ({
      name,
      type: extras.type ?? "string",
      kind: "primitive",
      base: extras.base ?? extras.type ?? "string",
      isArray: false,
      isNullable: false,
      ...extras,
    });
    const expanded = expandTypes([
      shaped(
        "keyed",
        [field("code", { type: "integer", base: "integer", isId: true })],
      ),
      shaped("alias", [], { kind: "inherit", inherits: "keyed" }),
      shaped(
        "settings",
        [
          field("owner_id", {
            type: "integer",
            base: "integer",
            references: "alias.code",
          }),
          field("key"),
          field("value"),
        ],
        { kind: "inherit", inherits: "dictionary" },
      ),
      shaped("alias_view", [], {
        kind: "inherit",
        inherits: "alias",
        union: ["settings"],
        tags: ["view_type"],
      }),
      shaped(
        "link",
        [
          field("left_id", { type: "integer", base: "integer" }),
          field("right_id", { type: "integer", base: "integer" }),
        ],
        { ids: ["left_id", "right_id"] },
      ),
      shaped(
        "link_settings",
        [
          field("pair", {
            type: "integer",
            base: "integer",
            references: ["link.left_id", "link.right_id"],
          }),
          field("key"),
          field("value"),
        ],
        { kind: "inherit", inherits: "dictionary" },
      ),
      shaped("link_view", [], {
        kind: "inherit",
        inherits: "link",
        union: ["link_settings"],
        tags: ["view_type"],
      }),
    ]);
    assert.deepEqual(
      expanded.find((t) => t.name === "alias_view")?.fields.map((f) => f.name),
      ["code", "key", "value"],
    );
    assert.deepEqual(
      expanded.find((t) => t.name === "link_view")?.fields.map((f) => f.name),
      ["left_id", "right_id", "key", "value"],
    );
  });

  it("fills an omitted or reference type from the parent column", () => {
    const field = (
      name: string,
      extras: Partial<Type["fields"][number]> = {},
    ): Type["fields"][number] => ({
      name,
      type: extras.type ?? "",
      kind: "primitive",
      base: extras.base ?? extras.type ?? "",
      isArray: false,
      isNullable: false,
      ...extras,
    });
    const twoHop = expandTypes([
      shaped("base", [
        field("id", { type: "integer", base: "integer", isId: true }),
      ]),
      shaped("contact_base", [], { kind: "inherit", inherits: "base" }),
      shaped("contact", [], { kind: "inherit", inherits: "contact_base" }),
      shaped("address_base", [
        field("contact_id", { references: "contact.id" }),
      ]),
    ]);
    const viaContact = twoHop
      .find((t) => t.name === "address_base")
      ?.fields.find((f) => f.name === "contact_id");
    assert.equal(viaContact?.type, "integer");
    assert.equal(viaContact?.base, "integer");
    const copied = expandTypes([
      shaped("base", [
        field("id", { type: "integer", base: "integer", isId: true }),
      ]),
      shaped("contact_base", [], { kind: "inherit", inherits: "base" }),
      shaped("address_base", [
        field("contact_id", { type: "reference", references: "contact_base.id" }),
      ]),
    ]);
    const viaBase = copied
      .find((t) => t.name === "address_base")
      ?.fields.find((f) => f.name === "contact_id");
    assert.equal(viaBase?.type, "integer");
    assert.equal(viaBase?.base, "integer");
    assert.throws(
      () =>
        expandTypes([
          shaped("base", [
            field("id", { type: "integer", base: "integer", isId: true }),
          ]),
          shaped("contact_base", [], { kind: "inherit", inherits: "base" }),
          shaped("contact", [], { kind: "inherit", inherits: "contact_base" }),
          shaped("address_base", [
            field("contact_id", {
              type: "string",
              base: "string",
              references: "contact.id",
            }),
          ]),
        ]),
      /address_base.contact_id type string does not match contact.id type integer/,
    );
  });

  it("throws when an authored reference type does not match the parent", () => {
    const field = (
      name: string,
      extras: Partial<Type["fields"][number]> = {},
    ): Type["fields"][number] => ({
      name,
      type: extras.type ?? "",
      kind: "primitive",
      base: extras.base ?? extras.type ?? "",
      isArray: false,
      isNullable: false,
      ...extras,
    });
    assert.throws(
      () =>
        expandTypes([
          shaped("base", [
            field("id", { type: "integer", base: "integer", isId: true }),
          ]),
          shaped("contact_base", [], { kind: "inherit", inherits: "base" }),
          shaped("address_base", [
            field("contact_id", {
              type: "string",
              base: "string",
              references: "contact_base.id",
            }),
          ]),
        ]),
      /address_base.contact_id type string does not match contact_base.id type integer/,
    );
  });

  it("keeps a singular entity type on a foreign-key reference", () => {
    const field = (
      name: string,
      extras: Partial<Type["fields"][number]> = {},
    ): Type["fields"][number] => ({
      name,
      type: extras.type ?? "",
      kind: extras.kind ?? "primitive",
      base: extras.base ?? extras.type ?? "",
      isArray: false,
      isNullable: extras.isNullable ?? false,
      ...extras,
    });
    const types = expandTypes([
      shaped("base", [
        field("id", { type: "integer", base: "integer", isId: true }),
      ]),
      shaped("category_base", [
        field("parent_id", {
          type: "",
          kind: "primitive",
          base: "",
          references: "category_base.id",
          isNullable: true,
        }),
        field("name", { type: "string", base: "string" }),
      ], { kind: "inherit", inherits: "base" }),
      shaped(
        "category",
        [
          field("parent", {
            type: "category",
            kind: "type",
            base: "category",
            references: "category_base.parent_id",
            isNullable: true,
          }),
        ],
        { tags: ["view_type"], kind: "inherit", inherits: "category_base" },
      ),
    ]);
    const category = types.find((type) => type.name === "category");
    const parent = category?.fields.find((item) => item.name === "parent");
    assert.equal(parent?.type, "category");
    assert.equal(parent?.kind, "type");
    assert.equal(parent?.base, "category");
    assert.deepEqual(
      category?.fields.map((item) => item.name),
      ["id", "name", "parent"],
    );
    const parentId = types
      .find((type) => type.name === "category_base")
      ?.fields.find((item) => item.name === "parent_id");
    assert.equal(parentId?.type, "integer");
  });

  it("throws when a reference names a missing type or field", () => {
    const field = (
      name: string,
      extras: Partial<Type["fields"][number]> = {},
    ): Type["fields"][number] => ({
      name,
      type: extras.type ?? "",
      kind: extras.kind ?? "primitive",
      base: extras.base ?? extras.type ?? "",
      isArray: extras.isArray ?? false,
      isNullable: false,
      ...extras,
    });
    assert.throws(
      () =>
        expandTypes([
          shaped("address_base", [
            field("ghosts", {
              type: "ghost[]",
              kind: "type",
              base: "ghost",
              isArray: true,
              references: "ghost.ghost_id",
            }),
          ]),
        ]),
      /address_base.ghosts references ghost.ghost_id has no type/,
    );
    assert.throws(
      () =>
        expandTypes([
          shaped("contact", [
            field("id", { type: "integer", base: "integer", isId: true }),
          ]),
          shaped("address_base", [
            field("contact_id", { references: "contact.missing" }),
          ]),
        ]),
      /address_base.contact_id references contact.missing has no type/,
    );
    assert.throws(
      () =>
        expandTypes([
          shaped("address_base", [
            field("loose", { references: "nowhere" }),
          ]),
        ]),
      /address_base.loose references nowhere has no type/,
    );
    const walked = expandTypes([
      shaped("base", [
        field("id", { type: "integer", base: "integer", isId: true }),
      ]),
      shaped("mid", [field("pk", { references: "base.id" })]),
      shaped("address_base", [
        field("contact_id", { type: "reference", references: "mid.pk" }),
      ]),
    ]);
    assert.equal(
      walked.find((t) => t.name === "address_base")?.fields.find((f) => f.name === "contact_id")
        ?.type,
      "integer",
    );
    assert.throws(
      () =>
        expandTypes([
          shaped("left", [field("right_id", { references: "right.id" })]),
          shaped("right", [field("id", { references: "left.right_id" })]),
        ]),
      /has no type/,
    );
    const mapped = expandTypes([
      shaped("labels", [field("key", { type: "string", base: "string" })]),
      shaped("card", [
        field("labels", {
          type: "labels{}",
          kind: "type",
          base: "labels",
          isMap: true,
          references: "labels.key",
        }),
      ]),
    ]);
    assert.equal(
      mapped.find((t) => t.name === "card")?.fields.find((f) => f.name === "labels")?.type,
      "labels{}",
    );
  });

  it("throws when a reference parent column cannot be found", () => {
    const field = (
      name: string,
      extras: Partial<Type["fields"][number]> = {},
    ): Type["fields"][number] => ({
      name,
      type: extras.type ?? "",
      kind: "primitive",
      base: extras.base ?? extras.type ?? "",
      isArray: false,
      isNullable: false,
      ...extras,
    });
    assert.throws(
      () =>
        expandTypes([
          shaped("address_base", [
            field("ghost_id", { references: "ghost.id" }),
          ]),
        ]),
      /address_base.ghost_id references ghost.id has no type/,
    );
  });

});
