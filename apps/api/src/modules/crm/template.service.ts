import {
  CRM_TEMPLATE_MEDIA,
  isViaPhone,
  type TCrmSaveTemplate,
  type TCrmTemplateMediaType,
  type TCrmTemplateUploadRequest,
} from "@palaloe/contracts";
import { ulid } from "ulid";
import { fail, ok, type Result } from "$lib/result";
import { accountsOf } from "$pkg/connections";
import { log } from "$pkg/logger";
import * as Meta from "$pkg/meta";
import * as Storage from "$pkg/storage";
import * as ChannelRepository from "./channel.repository";
import { isSample } from "./sample-id";
import { authorNames } from "./snippet.repository";
import type { TTemplateStatus } from "./template.repository";
import * as TemplateRepository from "./template.repository";
import {
  isMediaHeader,
  reviewComponents,
  toTemplateName,
} from "./template-message";

/**
 * Message templates for campaigns. A WhatsApp template is written here as a
 * draft, submitted to Meta for review, and usable once Meta approves it;
 * Meta's status is pulled back by `sync` (and every few minutes by the
 * scheduler). An Instagram template never leaves Palaloe: Instagram has no
 * template review, so it is usable as soon as it is saved.
 */

type TTemplateRow = NonNullable<
  Awaited<ReturnType<typeof TemplateRepository.findById>>
>;

/** Where header files live in the bucket. */
const HEADER_FOLDER = "templates";
/** WhatsApp edits are allowed only before or after a failed review. */
const EDITABLE: TTemplateStatus[] = ["DRAFT", "REJECTED"];

/** Meta's review statuses in ours; one Meta adds later keeps ours as it is. */
const META_STATUS: Record<string, TTemplateStatus> = {
  APPROVED: "APPROVED",
  PENDING: "PENDING",
  IN_APPEAL: "PENDING",
  REJECTED: "REJECTED",
  PAUSED: "PAUSED",
  DISABLED: "DISABLED",
  PENDING_DELETION: "DISABLED",
  DELETED: "DISABLED",
  ARCHIVED: "DISABLED",
};

const NOT_FOUND = () => fail("Template not found", 404);

const UNPROCESSABLE = (message: string, field?: string) =>
  fail(message, 422, field ? [{ field, message }] : undefined);

const NOT_CONFIGURED = () =>
  UNPROCESSABLE(
    "Templates need the WhatsApp account's ID. Add it under Settings, Connections."
  );

const isUniqueViolation = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  (error as { code?: unknown }).code === "P2002";

const metaReason = (error: unknown) =>
  error instanceof Meta.MetaApiError ? error.message : "could not reach Meta";

async function withAuthors(rows: TTemplateRow[]) {
  const names = await authorNames([
    ...new Set(rows.map((row) => row.createdById).filter(Boolean)),
  ] as string[]);
  return rows.map((row) => {
    const fullName = row.createdById ? names.get(row.createdById) : undefined;
    return {
      ...row,
      createdBy:
        row.createdById && fullName ? { id: row.createdById, fullName } : null,
    };
  });
}

async function present(row: TTemplateRow) {
  const [template] = await withAuthors([row]);
  return template;
}

/** The file name of a header uploaded here; null for any other URL. */
function headerObjectName(url: string | null): string | null {
  if (!url || !Storage.isOwnFile(url)) return null;
  // One ULID-named file, nothing that could climb out of the folder.
  return (
    new RegExp(`/${HEADER_FOLDER}/([0-9A-Za-z]+\\.[a-z0-9]+)$`).exec(
      url
    )?.[1] ?? null
  );
}

function mimeOf(objectName: string): TCrmTemplateMediaType | null {
  const ext = objectName.split(".").pop();
  const entry = Object.entries(CRM_TEMPLATE_MEDIA).find(
    ([, media]) => media.ext === ext
  );
  return (entry?.[0] as TCrmTemplateMediaType | undefined) ?? null;
}

/** A media header must be a file uploaded here: the server reads it back. */
function checkHeaderUrl(data: TCrmSaveTemplate) {
  if (!isMediaHeader(data.headerType) || data.headerMediaHandle) return null;
  const objectName = headerObjectName(data.headerMediaUrl);
  const mime = objectName ? mimeOf(objectName) : null;
  if (!objectName || !mime) {
    return UNPROCESSABLE("Upload the header file again", "headerMediaUrl");
  }
  if (CRM_TEMPLATE_MEDIA[mime].header !== data.headerType) {
    return UNPROCESSABLE(
      `That file does not fit a ${(data.headerType as string).toLowerCase()} header`,
      "headerMediaUrl"
    );
  }
  return null;
}

/**
 * Meta reviews a media header from a sample it holds itself, named by a
 * handle. The browser uploads the file to our storage only, so the handle is
 * made here, from that file, at submit time.
 */
async function ensureHeaderHandle(
  template: TTemplateRow
): Promise<
  { handle: string | null; error: null } | { handle: null; error: string }
> {
  if (!isMediaHeader(template.headerType) || template.headerMediaHandle) {
    return { handle: template.headerMediaHandle, error: null };
  }
  if (!Meta.canUploadSamples(template.channel.externalChannelId)) {
    return {
      handle: null,
      error:
        "A header with a file needs the Meta app's ID. Add it under Settings, Connections.",
    };
  }
  const objectName = headerObjectName(template.headerMediaUrl);
  const mime = objectName ? mimeOf(objectName) : null;
  if (!objectName || !mime) {
    return { handle: null, error: "Upload the header file again" };
  }
  let bytes: Uint8Array;
  try {
    bytes = await Storage.read(
      template.headerMediaUrl as string,
      CRM_TEMPLATE_MEDIA[mime].maxBytes
    );
  } catch (error) {
    log.error("Template header not readable from storage", {
      templateId: template.id,
      error,
    });
    return {
      handle: null,
      error: "Could not read the header file from storage: upload it again",
    };
  }
  try {
    const handle = await Meta.metaUploadSample(
      template.channel.externalChannelId,
      bytes,
      mime,
      objectName
    );
    return { handle, error: null };
  } catch (error) {
    log.error("Template header upload to Meta failed", {
      templateId: template.id,
      ...(error instanceof Meta.MetaApiError
        ? { status: error.status, code: error.code }
        : {}),
    });
    return {
      handle: null,
      error: `Meta did not take the header file: ${metaReason(error)}`,
    };
  }
}

export async function list(): Promise<Result<unknown>> {
  return ok(await withAuthors(await TemplateRepository.listAll()));
}

export async function getById(id: string): Promise<Result<unknown>> {
  const row = await TemplateRepository.findById(id);
  if (!row) return NOT_FOUND();
  return ok(await present(row));
}

const DUPLICATE = (data: TCrmSaveTemplate, name: string) =>
  fail(
    `A template named ${name} in "${data.language}" already exists on this channel`,
    409,
    [{ field: "name", message: "Already used" }]
  );

function fields(data: TCrmSaveTemplate, name: string) {
  return {
    name,
    displayName: data.displayName,
    category: data.category,
    language: data.language,
    channelId: data.channelId,
    headerType: data.headerType,
    headerText: data.headerText,
    headerMediaUrl: data.headerMediaUrl,
    headerMediaHandle: data.headerMediaHandle,
    bodyText: data.bodyText,
    bodyVariables: data.bodyVariables,
    bodySample: data.bodySample,
    footerText: data.footerText,
    buttons: data.buttons,
  };
}

export async function create(
  data: TCrmSaveTemplate,
  authorId: string
): Promise<Result<unknown>> {
  const channel = await ChannelRepository.findById(data.channelId);
  if (!channel || isSample(channel.id) || isViaPhone(channel)) {
    return UNPROCESSABLE("Pick a connected channel", "channelId");
  }
  const name = toTemplateName(data.name);
  if (!name) {
    return UNPROCESSABLE("Use letters or digits in the name", "name");
  }
  const headerError = checkHeaderUrl({ ...data, headerMediaHandle: null });
  if (headerError) return headerError;

  try {
    const row = await TemplateRepository.create({
      // The handle is made on submit, from the uploaded file.
      ...fields({ ...data, headerMediaHandle: null }, name),
      status: "DRAFT",
      createdById: authorId,
    });
    return ok(await present(row));
  } catch (error) {
    if (isUniqueViolation(error)) return DUPLICATE(data, name);
    throw error;
  }
}

export async function update(
  id: string,
  data: TCrmSaveTemplate
): Promise<Result<unknown>> {
  const row = await TemplateRepository.findById(id);
  if (!row) return NOT_FOUND();
  const whatsapp = row.channel.type === "WHATSAPP";
  if (whatsapp && !EDITABLE.includes(row.status)) {
    return fail(
      "Meta is reviewing or has approved this template, so it can no longer be edited. Make a new one instead.",
      409
    );
  }

  const name = toTemplateName(data.name);
  if (!name) {
    return UNPROCESSABLE("Use letters or digits in the name", "name");
  }
  if (
    row.metaTemplateId &&
    (name !== row.name ||
      data.language !== row.language ||
      data.channelId !== row.channelId)
  ) {
    return UNPROCESSABLE(
      "Meta already knows this template: its name, language and channel stay as they are"
    );
  }
  if (data.channelId !== row.channelId) {
    const channel = await ChannelRepository.findById(data.channelId);
    if (!channel || isSample(channel.id) || isViaPhone(channel)) {
      return UNPROCESSABLE("Pick a connected channel", "channelId");
    }
  }

  // The handle is ours, never the client's: it names the file Meta was
  // given, so it survives only while the header file stays the same.
  const saved = {
    ...data,
    headerMediaHandle:
      isMediaHeader(data.headerType) &&
      data.headerMediaUrl === row.headerMediaUrl
        ? row.headerMediaHandle
        : null,
  };
  const headerError = checkHeaderUrl(saved);
  if (headerError) return headerError;

  try {
    const updated = await TemplateRepository.update(id, {
      ...fields(saved, name),
      // A rejected template goes back to a draft once it is fixed.
      ...(row.status === "REJECTED" ? { status: "DRAFT" as const } : {}),
    });
    return ok(await present(updated));
  } catch (error) {
    if (isUniqueViolation(error)) return DUPLICATE(data, name);
    throw error;
  }
}

export async function remove(id: string): Promise<Result<unknown>> {
  const row = await TemplateRepository.findById(id);
  if (!row) return NOT_FOUND();
  if ((await TemplateRepository.countLiveBroadcasts(id)) > 0) {
    return fail(
      "A campaign is still sending with this template. Finish or cancel it first.",
      409
    );
  }

  const from = row.channel.externalChannelId;
  if (row.metaTemplateId && Meta.hasTemplates(from)) {
    try {
      await Meta.whatsappDeleteTemplate(from, row.name, row.metaTemplateId);
    } catch (error) {
      // Meta keeping a copy does not stop Palaloe forgetting it.
      log.warn("Template delete on Meta failed", {
        templateId: id,
        status: error instanceof Meta.MetaApiError ? error.status : undefined,
        code: error instanceof Meta.MetaApiError ? error.code : undefined,
      });
    }
  }
  await TemplateRepository.remove(id);
  return ok({ id });
}

/** Sends a WhatsApp draft (or a fixed rejected one) to Meta for review. */
export async function submit(id: string): Promise<Result<unknown>> {
  const row = await TemplateRepository.findById(id);
  if (!row) return NOT_FOUND();
  if (row.channel.type !== "WHATSAPP") {
    return UNPROCESSABLE(
      "Instagram templates are not reviewed: use it in a campaign as it is"
    );
  }
  if (!EDITABLE.includes(row.status)) {
    return fail("This template has already been submitted", 409);
  }
  const from = row.channel.externalChannelId;
  if (!Meta.hasTemplates(from)) return NOT_CONFIGURED();

  const header = await ensureHeaderHandle(row);
  if (header.error !== null) return UNPROCESSABLE(header.error);
  const components = reviewComponents({
    ...row,
    headerMediaHandle: header.handle,
  });

  let metaTemplateId = row.metaTemplateId;
  let status: TTemplateStatus = "PENDING";
  try {
    if (metaTemplateId) {
      await Meta.whatsappEditTemplate(from, metaTemplateId, components);
    } else {
      const created = await Meta.whatsappCreateTemplate(from, {
        name: row.name,
        language: row.language,
        category: row.category,
        components,
      });
      metaTemplateId = created.id;
      status = (created.status && META_STATUS[created.status]) || "PENDING";
    }
  } catch (error) {
    log.error("Template submit failed", {
      templateId: id,
      status: error instanceof Meta.MetaApiError ? error.status : undefined,
      code: error instanceof Meta.MetaApiError ? error.code : undefined,
    });
    // Keep the handle: the sample is still good for the next try.
    if (header.handle !== row.headerMediaHandle) {
      await TemplateRepository.update(id, {
        headerMediaHandle: header.handle,
      });
    }
    return UNPROCESSABLE(
      `Meta did not accept the template: ${metaReason(error)}`
    );
  }

  const updated = await TemplateRepository.update(id, {
    status,
    metaTemplateId,
    metaRejectionReason: null,
    headerMediaHandle: header.handle,
  });
  return ok(await present(updated));
}

/** Pulls one template's review status from Meta. */
async function pullStatus(row: TTemplateRow): Promise<TTemplateRow> {
  const remote = await Meta.whatsappGetTemplate(
    row.channel.externalChannelId,
    row.metaTemplateId as string
  );
  const status = (remote.status && META_STATUS[remote.status]) || row.status;
  const rejectedReason = status === "REJECTED" ? remote.rejectedReason : null;
  if (status === row.status && rejectedReason === row.metaRejectionReason) {
    return row;
  }
  return TemplateRepository.update(row.id, {
    status,
    metaRejectionReason: rejectedReason,
  });
}

export async function sync(id: string): Promise<Result<unknown>> {
  const row = await TemplateRepository.findById(id);
  if (!row) return NOT_FOUND();
  if (row.channel.type !== "WHATSAPP" || !row.metaTemplateId) {
    return UNPROCESSABLE("This template has not been submitted to Meta");
  }
  if (!Meta.hasTemplates(row.channel.externalChannelId)) {
    return NOT_CONFIGURED();
  }
  try {
    return ok(await present(await pullStatus(row)));
  } catch (error) {
    return UNPROCESSABLE(
      `Could not read the status from Meta: ${metaReason(error)}`
    );
  }
}

const canSync = () =>
  accountsOf("whatsapp").some(({ account }) => Meta.hasTemplates(account));

/** Pulls every template whose review can still change; never throws. */
export async function syncAll(): Promise<{ synced: number; failed: number }> {
  if (!canSync()) return { synced: 0, failed: 0 };
  let synced = 0;
  let failed = 0;
  for (const { id } of await TemplateRepository.listSyncable()) {
    try {
      const row = await TemplateRepository.findById(id);
      // Its number was taken out: nobody to ask about it.
      if (!row || !Meta.hasTemplates(row.channel.externalChannelId)) continue;
      await pullStatus(row);
      synced += 1;
    } catch (error) {
      failed += 1;
      log.warn("Template sync failed", {
        templateId: id,
        status: error instanceof Meta.MetaApiError ? error.status : undefined,
        code: error instanceof Meta.MetaApiError ? error.code : undefined,
      });
    }
  }
  return { synced, failed };
}

export async function syncAllRequest(): Promise<Result<unknown>> {
  if (!canSync()) return NOT_CONFIGURED();
  return ok(await syncAll());
}

/**
 * An upload URL for a header file. The browser PUTs the file straight to
 * storage, so a 16 MB video never crosses the API's 1 MB body limit; `url`
 * is the public link campaigns send and Meta's sample is made from.
 */
export function uploadHeader(data: TCrmTemplateUploadRequest): Result<unknown> {
  if (!Storage.isStorageConfigured()) {
    return UNPROCESSABLE(
      "This server has no folder for files. Connect a bucket under Settings, Connections."
    );
  }
  const media = CRM_TEMPLATE_MEDIA[data.contentType];
  const storageKey = `${HEADER_FOLDER}/${ulid()}.${media.ext}`;
  return ok({
    ...Storage.place(storageKey, media.maxBytes),
    storageKey,
    headerType: media.header,
  });
}
