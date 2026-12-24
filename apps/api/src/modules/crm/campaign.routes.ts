import {
  apiPaths,
  crmCreateBroadcastSchema,
  crmPreviewImportSchema,
  crmSaveTemplateSchema,
  crmTemplateUploadSchema,
} from "@palaloe/contracts";
import { Hono } from "hono";
import { callerOf } from "$lib/access";
import { bodyOf, idOf, send, withBody, withQuery } from "$lib/http";
import * as Broadcasts from "./broadcast.service";
import {
  broadcastListQuerySchema,
  broadcastPreviewQuerySchema,
  broadcastRecipientsQuerySchema,
} from "./crm.validation";
import * as Templates from "./template.service";

/** Message templates, and the campaigns that send them. */

const paths = apiPaths.crm;
const router = new Hono();

// Fixed paths come before /:id, or they would be read as an id.
router.post(
  paths.templateHeaderUpload,
  withBody(crmTemplateUploadSchema),
  (c) => send(c, Templates.uploadHeader(bodyOf(c, crmTemplateUploadSchema)))
);
router.post(paths.templatesSyncAll, async (c) =>
  send(c, await Templates.syncAllRequest(), "Synced with Meta")
);
router.get(paths.templates, async (c) => send(c, await Templates.list()));
router.post(paths.templates, withBody(crmSaveTemplateSchema), async (c) =>
  send(
    c,
    await Templates.create(bodyOf(c, crmSaveTemplateSchema), callerOf(c).id),
    "Template saved",
    201
  )
);
router.get(paths.templateById, async (c) =>
  send(c, await Templates.getById(idOf(c)))
);
router.put(paths.templateById, withBody(crmSaveTemplateSchema), async (c) =>
  send(
    c,
    await Templates.update(idOf(c), bodyOf(c, crmSaveTemplateSchema)),
    "Template saved"
  )
);
router.delete(paths.templateById, async (c) =>
  send(c, await Templates.remove(idOf(c)), "Template deleted")
);
router.post(paths.templateSubmit, async (c) =>
  send(c, await Templates.submit(idOf(c)), "Submitted to Meta")
);
router.post(paths.templateSync, async (c) =>
  send(c, await Templates.sync(idOf(c)), "Synced with Meta")
);

router.get(
  paths.broadcastPreview,
  withQuery(broadcastPreviewQuerySchema, async (c, query) =>
    send(c, await Broadcasts.preview(query))
  )
);
router.post(
  paths.broadcastPreviewImport,
  withBody(crmPreviewImportSchema),
  async (c) =>
    send(
      c,
      await Broadcasts.previewImport(bodyOf(c, crmPreviewImportSchema).contacts)
    )
);
router.get(
  paths.broadcasts,
  withQuery(broadcastListQuerySchema, async (c, { platform }) =>
    send(c, await Broadcasts.list(platform))
  )
);
router.post(paths.broadcasts, withBody(crmCreateBroadcastSchema), async (c) =>
  send(
    c,
    await Broadcasts.create(
      bodyOf(c, crmCreateBroadcastSchema),
      callerOf(c).id
    ),
    "Campaign saved",
    201
  )
);
router.get(paths.broadcastById, async (c) =>
  send(c, await Broadcasts.getById(idOf(c)))
);
router.get(
  paths.broadcastRecipients,
  withQuery(broadcastRecipientsQuerySchema, async (c, query) =>
    send(c, await Broadcasts.recipients(idOf(c), query))
  )
);
router.post(paths.broadcastStart, async (c) =>
  send(c, await Broadcasts.start(idOf(c)), "Campaign queued")
);
router.post(paths.broadcastPause, async (c) =>
  send(c, await Broadcasts.pause(idOf(c)), "Campaign paused")
);
router.post(paths.broadcastCancel, async (c) =>
  send(c, await Broadcasts.cancel(idOf(c)), "Campaign canceled")
);

export default router;
