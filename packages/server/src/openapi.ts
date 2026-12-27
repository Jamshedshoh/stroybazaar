import {
  OpenAPIRegistry,
  OpenApiGeneratorV3,
  type RouteConfig,
} from "@asteasolutions/zod-to-openapi";
import type { UserRole } from "@stroybazaar/db";
import express, { type Request, type RequestHandler, type Response } from "express";
import multer from "multer";
import swaggerUi from "swagger-ui-express";
import { stringify } from "yaml";
import type { z as zod } from "zod";
import { z } from "./zod";
import type { AuthUser } from "./auth";
import { ErrorSchema, forbidden, unauthorized, unprocessable } from "./errors";

type OpenAPIObjectConfig = Parameters<OpenApiGeneratorV3["generateDocument"]>[0];
type ZodObject = zod.ZodObject<zod.ZodRawShape>;
type ZodType = zod.ZodType;
type Infer<T> = T extends ZodType ? zod.output<T> : undefined;

/** `public` needs no token; `authenticated` needs any user; a role list restricts further. */
export type Access = "public" | "authenticated" | readonly UserRole[];

type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 422 | 429 | 500 | 502 | 503;

const ERROR_RESPONSES: Record<ErrorStatus, [name: string, description: string]> = {
  400: ["BadRequest", "Malformed request."],
  401: ["Unauthorized", "Missing or invalid token."],
  403: ["Forbidden", "Authenticated but not allowed (wrong role or not the owner)."],
  404: ["NotFound", "Resource not found."],
  409: ["Conflict", "Invalid state transition or duplicate resource."],
  422: ["ValidationError", "Request or business validation failed."],
  429: ["TooManyRequests", "Rate limited."],
  500: ["ServerError", "Unexpected error."],
  502: ["BadGateway", "A provider this service relies on refused or failed the request."],
  503: ["ServiceUnavailable", "A service this one relies on couldn't do its part. Try again later."],
};

/** A file sent as `multipart/form-data`, held in memory. */
export interface UploadedFile {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
  size: number;
}

/** A route that takes one file as `multipart/form-data`; the other form fields are validated by `body`. */
export interface UploadSpec {
  /** Form field holding the file. */
  field: string;
  maxBytes: number;
  description?: string;
}

export interface HandlerContext<P, Q, H, B> {
  req: Request;
  res: Response;
  params: Infer<P>;
  query: Infer<Q>;
  headers: Infer<H>;
  body: Infer<B>;
  /** The authenticated user. Only present when `access` is not `public`. */
  user: AuthUser;
  /** The uploaded file, for routes with `upload`. */
  file?: UploadedFile;
}

export interface RouteDefinition<
  P extends ZodObject | undefined,
  Q extends ZodObject | undefined,
  H extends ZodObject | undefined,
  B extends ZodType | undefined,
  R extends ZodType | undefined,
> {
  method: "get" | "post" | "put" | "patch" | "delete";
  /** OpenAPI-style path relative to the router, e.g. `/rfqs/{rfqId}`. */
  path: string;
  tags: string[];
  summary: string;
  description?: string;
  deprecated?: boolean;
  access: Access;
  params?: P;
  query?: Q;
  headers?: H;
  body?: B;
  /** Take a file as `multipart/form-data` instead of a JSON body. */
  upload?: UploadSpec;
  response: { status: 200 | 201 | 204; description: string; schema?: R };
  /** Extra documented error responses. 401/403/422/500 are added automatically where they apply. */
  errors?: ErrorStatus[];
  handler: (
    ctx: HandlerContext<P, Q, H, B>,
  ) => Promise<R extends ZodType ? zod.input<R> : void> | (R extends ZodType ? zod.input<R> : void);
}

/**
 * An Express router whose routes are documented as they are declared, so the generated
 * OpenAPI document always matches what the server validates and returns.
 */
export class ApiRouter {
  readonly registry = new OpenAPIRegistry();
  readonly router = express.Router();

  constructor() {
    this.registry.register("Error", ErrorSchema);
    this.registry.registerComponent("securitySchemes", "bearerAuth", {
      type: "http",
      scheme: "bearer",
      bearerFormat: "JWT",
    });
    for (const [name, description] of Object.values(ERROR_RESPONSES)) {
      this.registry.registerComponent("responses", name, {
        description,
        content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
      });
    }
  }

  route<
    P extends ZodObject | undefined = undefined,
    Q extends ZodObject | undefined = undefined,
    H extends ZodObject | undefined = undefined,
    B extends ZodType | undefined = undefined,
    R extends ZodType | undefined = undefined,
  >(def: RouteDefinition<P, Q, H, B, R>) {
    this.registry.registerPath(toRouteConfig(def));

    const expressPath = def.path.replace(/\{(\w+)\}/g, ":$1");
    const middleware: RequestHandler[] = def.upload ? [singleFile(def.upload)] : [];
    this.router[def.method](expressPath, ...middleware, async (req, res) => {
      checkAccess(req, def.access);

      const ctx = {
        req,
        res,
        params: def.params ? def.params.parse(req.params) : undefined,
        query: def.query ? def.query.parse(req.query) : undefined,
        headers: def.headers ? def.headers.parse(req.headers) : undefined,
        body: def.body ? def.body.parse(req.body ?? {}) : undefined,
        user: req.user,
        file: req.file,
      } as HandlerContext<P, Q, H, B>;

      const result = await def.handler(ctx);
      if (def.response.status === 204 || !def.response.schema) {
        res.status(def.response.status).end();
        return;
      }
      // Parsing the output keeps responses to exactly the documented shape.
      res.status(def.response.status).json(def.response.schema.parse(result));
    });
    return this;
  }

  document(config: Omit<OpenAPIObjectConfig, "openapi" | "security">) {
    const document = new OpenApiGeneratorV3(this.registry.definitions).generateDocument({
      openapi: "3.0.3",
      security: [{ bearerAuth: [] }],
      ...config,
    });
    liftNullableMembers(document);
    return document;
  }
}

const NOTE_KEYS = new Set(["nullable", "description", "example", "deprecated", "title", "default"]);

/** A member that only says "or null", perhaps with notes such as a description. */
const isNullableNote = (member: unknown): member is Record<string, unknown> =>
  !!member &&
  typeof member === "object" &&
  (member as { nullable?: unknown }).nullable === true &&
  Object.keys(member).every((key) => NOTE_KEYS.has(key));

/**
 * zod-to-openapi writes a nullable union or reference for OpenAPI 3.0 with an extra
 * `{ nullable: true }` member in `oneOf`, `anyOf` or `allOf`, which client generators read as
 * "anything", losing the null. This moves the member (and its notes) onto the schema itself.
 */
function liftNullableMembers(node: unknown): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) return node.forEach(liftNullableMembers);
  const schema = node as Record<string, unknown>;
  for (const key of ["oneOf", "anyOf", "allOf"]) {
    const members = schema[key];
    if (!Array.isArray(members) || !members.some(isNullableNote)) continue;
    for (const note of members.filter(isNullableNote)) {
      for (const [name, value] of Object.entries(note)) if (!(name in schema)) schema[name] = value;
    }
    schema[key] = members.filter((member) => !isNullableNote(member));
    schema.nullable = true;
  }
  Object.values(schema).forEach(liftNullableMembers);
}

/** Parses one file from `multipart/form-data` into memory, refusing oversized or extra files with 422. */
function singleFile(spec: UploadSpec): RequestHandler {
  const parse = multer({ storage: multer.memoryStorage(), limits: { fileSize: spec.maxBytes, files: 1 } }).single(
    spec.field,
  );
  return (req, res, next) => {
    parse(req, res, (err: unknown) => {
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return next(
            unprocessable("FILE_TOO_LARGE", `The file is larger than ${spec.maxBytes} bytes.`, { maxBytes: spec.maxBytes }),
          );
        }
        return next(unprocessable("BAD_UPLOAD", err.message, { field: err.field }));
      }
      next(err);
    });
  };
}

function checkAccess(req: Request, access: Access) {
  if (access === "public") return;
  if (!req.user) throw unauthorized();
  if (access !== "authenticated" && !access.includes(req.user.role)) {
    throw forbidden(`This action requires one of these roles: ${access.join(", ")}.`);
  }
}

function toRouteConfig(def: RouteDefinition<any, any, any, any, any>): RouteConfig {
  const errors = new Set<ErrorStatus>(def.errors);
  if (def.access !== "public") errors.add(401);
  if (Array.isArray(def.access)) errors.add(403);
  if (def.body) errors.add(400);
  if (def.body || def.query || def.params || def.upload) errors.add(422);
  errors.add(500);

  const responses: RouteConfig["responses"] = {
    [def.response.status]: {
      description: def.response.description,
      ...(def.response.schema && { content: { "application/json": { schema: def.response.schema } } }),
    },
  };
  for (const status of [...errors].sort()) {
    responses[status] = { $ref: `#/components/responses/${ERROR_RESPONSES[status][0]}` };
  }

  const roles = Array.isArray(def.access) ? `\n\n**Roles:** ${def.access.join(", ")}` : "";
  return {
    method: def.method,
    path: def.path,
    tags: def.tags,
    summary: def.summary,
    description: def.description || roles ? `${def.description ?? ""}${roles}`.trim() : undefined,
    deprecated: def.deprecated,
    security: def.access === "public" ? [] : [{ bearerAuth: [] }],
    request: {
      params: def.params,
      query: def.query,
      headers: def.headers,
      body: def.upload
        ? { required: true, content: { "multipart/form-data": { schema: uploadSchema(def.upload, def.body) } } }
        : def.body && { required: true, content: { "application/json": { schema: def.body } } },
    },
    responses,
  };
}

/** The form a file upload takes: the file field plus the route's other fields. */
function uploadSchema(spec: UploadSpec, body: ZodType | undefined) {
  const fields = (body ?? z.object({})) as ZodObject;
  return fields.extend({
    [spec.field]: z.string().openapi({
      type: "string",
      format: "binary",
      description: spec.description ?? `The file, at most ${spec.maxBytes} bytes.`,
    }),
  });
}

/** Serves `/openapi.json`, `/openapi.yaml` and Swagger UI at `/docs`. */
export function openApiDocs(getDocument: () => object) {
  let cached: object | undefined;
  const document = () => (cached ??= getDocument());

  const router = express.Router();
  router.get("/openapi.json", (_req, res) => {
    res.json(document());
  });
  router.get("/openapi.yaml", (_req, res) => {
    res.type("application/yaml").send(stringify(document()));
  });
  router.use(
    "/docs",
    swaggerUi.serveFiles(undefined, { swaggerUrl: "/openapi.json" }),
    swaggerUi.setup(undefined, { swaggerUrl: "/openapi.json" }),
  );
  return router;
}
