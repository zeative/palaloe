import { clsx } from "clsx";
import { Correct } from "./correct";
import { Icon } from "./icon";
import { Message } from "./message";

const PROVIDERS = [
  ["simple-icons:openai", "OpenAI"],
  ["simple-icons:claude", "Claude"],
  ["simple-icons:googlegemini", "Gemini"],
  ["simple-icons:openrouter", "OpenRouter"],
  ["simple-icons:qwen", "Qwen"],
  ["simple-icons:deepseek", "DeepSeek"],
  ["simple-icons:mistralai", "Mistral"],
  ["bxl:groq-ai", "Groq"],
  ["bxl:grok", "Grok"],
  ["solar:server-minimalistic-linear", "Your own server"],
] as const;

const PAPERS = [
  {
    title: "Size guide",
    text: "S: chest 52, length 68\nM: chest 55, length 70\nL: chest 58, length 72\n\nLinen gives a little after the first wash. Between two sizes, take the larger one.",
  },
  {
    title: "Exchanges and returns",
    used: "A wrong or damaged item is ours to pay for, both ways.",
    text: "\n\nAnything else can come back within 7 days, unworn and with its tags.",
  },
  {
    title: "Delivery and couriers",
    text: "Orders paid before 2 pm ship the same day.\n\nJava: 2 to 3 days.\nElsewhere: 4 to 6 days.\n\nEvery parcel has a tracking number.",
  },
];

export function Ai() {
  return (
    <section id="ai" className="wrap pt-28 md:pt-44">
      <h2 className="type-section max-w-[12ch]">An AI you can check</h2>

      <div className="mt-12 grid grid-cols-1 gap-x-20 gap-y-20 md:mt-16 lg:grid-cols-2">
        <div>
          <h3 className="type-part">It answers from what you wrote</h3>
          <p className="text-muted-foreground mt-2">
            And shows the page it used.
          </p>
          <Papers />
        </div>
        <div>
          <h3 className="type-part">Wrong once, right from then on</h3>
          <p className="text-muted-foreground mt-2">
            Correct an answer, and the next customer gets yours.
          </p>
          <div className="mt-8">
            <Correct />
          </div>
        </div>
      </div>

      <div className="mt-20 md:mt-24">
        <h3 className="type-part">It runs on your own key</h3>
        <ul className="mt-6 flex flex-wrap gap-x-9 gap-y-4">
          {PROVIDERS.map(([icon, name]) => (
            <li
              key={name}
              className="flex items-center gap-2.5 text-[1.0625rem] font-medium"
            >
              <Icon name={icon} />
              {name}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Pages of the knowledge base, and the answer one of them led to. */
function Papers() {
  return (
    <div className="mt-8">
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        {PAPERS.map(({ title, text, used }, i) => (
          <li
            key={title}
            className={clsx(
              "bg-card shadow-float relative h-48 overflow-hidden rounded-[0.625rem] p-3.5 sm:h-56 sm:p-4",
              // A phone has room for two.
              i === 2 && "max-sm:hidden",
            )}
          >
            <p className="text-[0.8125rem] leading-tight font-semibold sm:text-[0.875rem]">
              {title}
            </p>
            <p className="text-muted-foreground mt-2.5 h-full mask-b-from-45% mask-b-to-75% text-xs leading-[1.55] whitespace-pre-line">
              {used ? (
                <mark className="bg-brand-soft text-foreground -mx-0.5 rounded-sm box-decoration-clone px-0.5 py-px">
                  {used}
                </mark>
              ) : null}
              {text}
            </p>
          </li>
        ))}
      </ul>
      <div className="mt-6 flex flex-col gap-3">
        <Message isLarge by="them">
          It came with a stain. Who pays the return?
        </Message>
        <Message
          isLarge
          by="ai"
          source={{ kind: "document", title: "Exchanges and returns" }}
        >
          We do, both ways.
        </Message>
      </div>
    </div>
  );
}
