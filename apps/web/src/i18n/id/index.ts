import type { TSpeech } from "../say";
import { ai } from "./ai";
import { calendar } from "./calendar";
import { common } from "./common";
import { customers } from "./customers";
import { inbox } from "./inbox";
import { reach } from "./reach";
import { settings } from "./settings";
import { shell } from "./shell";
import { server } from "./server";

const indonesian: TSpeech = {
  language: "id",
  words: {
    ...ai,
    ...calendar,
    ...common,
    ...customers,
    ...inbox,
    ...reach,
    ...settings,
    ...shell,
  },
  server,
};
export default indonesian;
