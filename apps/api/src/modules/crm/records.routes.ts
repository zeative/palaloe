import {
  addCompanySchema,
  addDealSchema,
  addFieldSchema,
  addTaskSchema,
  apiPaths,
  can,
  changeCompanySchema,
  changeDealSchema,
  changeFieldSchema,
  changeTaskSchema,
  dealBoardQuerySchema,
  dealQuerySchema,
  dealSettingsSchema,
  fieldOrderSchema,
  noteSchema,
  OWNER,
  stageOrderSchema,
  stageSchema,
  taskCountsQuerySchema,
  taskQuerySchema,
  timelineQuerySchema,
} from "@palaloe/contracts";
import { type Context, Hono, type MiddlewareHandler } from "hono";
import { z } from "zod";
import { callerOf, refuseRole } from "$lib/access";
import { bodyOf, idOf, refuse, send, withBody, withQuery } from "$lib/http";
import { ok } from "$lib/result";
import * as Companies from "./companies.service";
import * as ContactFill from "./contact-fill.service";
import { companyListQuerySchema } from "./crm.validation";
import * as Stages from "./deal-stages.service";
import * as Deals from "./deals.service";
import * as Fields from "./fields.service";
import * as Memory from "./memory.service";
import * as Notes from "./notes.service";
import * as Sight from "./sight";
import * as Tasks from "./tasks.service";
import * as Timeline from "./timeline.service";

/** What is known of customers beside their chats: companies, deals, tasks, notes. */

const paths = apiPaths.crm;
const router = new Hono();

/** After `withBody`: who and what it names has to be there for them. */
const inSight: MiddlewareHandler = async (c, next) => {
  const { contactId, dealId } = bodyOf(
    c,
    z.object({
      contactId: z.string().nullish(),
      dealId: z.string().nullish(),
    })
  );
  return (await Sight.reachesAll({ contact: contactId, deal: dealId }))
    ? next()
    : refuse(c, 422, "Something in it was deleted. Load it again.");
};

// --- Everything that happened, and notes -------------------------------------------

/** Each part of the story is only for who may see it elsewhere too. */
const seesOf = (c: Context): Timeline.TSees => {
  const { access } = callerOf(c);
  return {
    chats: can(access, "inbox"),
    deals: can(access, "deals"),
    tasks: can(access, "tasks"),
  };
};
const timeline = (of: typeof Timeline.ofContact | typeof Timeline.ofCompany) =>
  withQuery(timelineQuerySchema, async (c, { before }) =>
    send(c, await of(idOf(c), seesOf(c), before ? new Date(before) : undefined))
  );
router.get(paths.contactTimeline, timeline(Timeline.ofContact));
router.get(paths.companyTimeline, timeline(Timeline.ofCompany));
router.get(paths.dealTimeline, timeline(Timeline.ofDeal));

for (const [path, subject] of [
  [paths.contactNotes, "contact"],
  [paths.companyNotes, "company"],
  [paths.dealNotes, "deal"],
] as const) {
  router.post(path, withBody(noteSchema), async (c) =>
    send(
      c,
      await Notes.add(subject, idOf(c), bodyOf(c, noteSchema), callerOf(c).id),
      "Saved",
      201
    )
  );
}
router.put(paths.noteById, withBody(noteSchema), async (c) =>
  send(
    c,
    await Notes.change(idOf(c), bodyOf(c, noteSchema), callerOf(c).id),
    "Saved"
  )
);
router.delete(paths.noteById, async (c) => {
  const { id, role } = callerOf(c);
  return send(c, await Notes.remove(idOf(c), id, role === OWNER), "Deleted");
});

/** It says what is in their chat, so that has to be open to them as well. */
router.post(paths.contactFill, async (c) =>
  can(callerOf(c).access, "inbox")
    ? send(c, await ContactFill.read(idOf(c)))
    : refuseRole(c)
);

// --- What the AI remembers of them -------------------------------------------------

router.get(paths.contactMemories, async (c) =>
  send(c, await Memory.list(idOf(c)))
);
router.delete(paths.contactMemory, async (c) =>
  send(
    c,
    await Memory.remove(idOf(c), c.req.param("memoryId") as string),
    "Forgotten"
  )
);

// --- Companies ----------------------------------------------------------------------

router.get(
  paths.companies,
  withQuery(companyListQuerySchema, async (c, query) =>
    send(c, await Companies.list(query))
  )
);
router.post(paths.companies, withBody(addCompanySchema), async (c) =>
  send(c, await Companies.add(bodyOf(c, addCompanySchema)), "Saved", 201)
);
router.get(paths.companyById, async (c) =>
  send(c, await Companies.getById(idOf(c)))
);
router.put(paths.companyById, withBody(changeCompanySchema), async (c) =>
  send(
    c,
    await Companies.change(idOf(c), bodyOf(c, changeCompanySchema)),
    "Saved"
  )
);
router.delete(paths.companyById, async (c) =>
  send(c, await Companies.remove(idOf(c)), "Deleted")
);

// --- Deals ----------------------------------------------------------------------------

router.get(
  paths.deals,
  withQuery(dealQuerySchema, async (c, query) =>
    send(c, await Deals.list(query))
  )
);
router.post(paths.deals, withBody(addDealSchema), inSight, async (c) =>
  send(c, await Deals.add(bodyOf(c, addDealSchema)), "Saved", 201)
);
// Before the one about a single deal, whose path this would match.
router.get(
  paths.dealBoard,
  withQuery(dealBoardQuerySchema, async (c, query) =>
    send(c, await Deals.board(query))
  )
);
router.get(paths.dealById, async (c) => send(c, await Deals.getById(idOf(c))));
router.put(paths.dealById, withBody(changeDealSchema), inSight, async (c) =>
  send(c, await Deals.change(idOf(c), bodyOf(c, changeDealSchema)), "Saved")
);
router.delete(paths.dealById, async (c) =>
  send(c, await Deals.remove(idOf(c)), "Deleted")
);

router.get(paths.dealStages, async (c) => send(c, await Stages.list()));
router.post(paths.dealStages, withBody(stageSchema), async (c) =>
  send(c, await Stages.add(bodyOf(c, stageSchema)), "Saved", 201)
);
router.put(paths.dealStageOrder, withBody(stageOrderSchema), async (c) =>
  send(c, await Stages.order(bodyOf(c, stageOrderSchema).ids), "Saved")
);
router.put(paths.dealStageById, withBody(stageSchema), async (c) =>
  send(c, await Stages.change(idOf(c), bodyOf(c, stageSchema)), "Saved")
);
router.delete(paths.dealStageById, async (c) =>
  send(c, await Stages.remove(idOf(c)), "Deleted")
);
router.get(paths.dealSettings, async (c) => send(c, await Stages.settings()));
router.put(paths.dealSettings, withBody(dealSettingsSchema), async (c) =>
  send(c, await Stages.changeSettings(bodyOf(c, dealSettingsSchema)), "Saved")
);

// --- Tasks ----------------------------------------------------------------------------

/** What a deal is called is for who may see deals. */
router.get(
  paths.tasks,
  withQuery(taskQuerySchema, async (c, query) => {
    const tasks = await Tasks.list(query);
    if (!tasks.ok || seesOf(c).deals) return send(c, tasks);
    return send(c, ok(tasks.data.map((task) => ({ ...task, deal: null }))));
  })
);
router.post(paths.tasks, withBody(addTaskSchema), inSight, async (c) =>
  send(c, await Tasks.add(bodyOf(c, addTaskSchema)), "Saved", 201)
);
router.get(
  paths.taskCounts,
  withQuery(taskCountsQuerySchema, async (c, query) =>
    send(c, await Tasks.counts(callerOf(c).id, query))
  )
);
router.put(paths.taskById, withBody(changeTaskSchema), inSight, async (c) =>
  send(
    c,
    await Tasks.change(idOf(c), bodyOf(c, changeTaskSchema), callerOf(c).id),
    "Saved"
  )
);
router.delete(paths.taskById, async (c) =>
  send(c, await Tasks.remove(idOf(c)), "Deleted")
);

// --- Fields of the shop's own ----------------------------------------------------------

router.get(paths.fields, async (c) => send(c, await Fields.list()));
router.post(paths.fields, withBody(addFieldSchema), async (c) =>
  send(c, await Fields.add(bodyOf(c, addFieldSchema)), "Saved", 201)
);
router.put(paths.fieldOrder, withBody(fieldOrderSchema), async (c) =>
  send(c, await Fields.order(bodyOf(c, fieldOrderSchema)), "Saved")
);
router.put(paths.fieldById, withBody(changeFieldSchema), async (c) =>
  send(c, await Fields.change(idOf(c), bodyOf(c, changeFieldSchema)), "Saved")
);
router.delete(paths.fieldById, async (c) =>
  send(c, await Fields.remove(idOf(c)), "Deleted")
);

export default router;
