import { BrandMark } from "./brand";
import { Skyline } from "./skyline";

/** What is not there yet: only its name, and what size of shop it is for. */
export function Enterprise() {
  return (
    <section
      id="enterprise"
      aria-labelledby="enterprise-name"
      className="relative isolate mx-0 overflow-hidden rounded-[1.75rem] bg-[#0b0b0d] text-white md:mx-3 md:rounded-[2.25rem]"
    >
      <Skyline className="text-brand absolute inset-x-0 bottom-0 -z-10 h-[58%] w-full md:h-[88%]" />
      {/* The words stay readable whatever is lit behind them. */}
      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,#0b0b0d_30%,transparent_62%)] md:bg-[radial-gradient(90%_120%_at_0%_0%,#0b0b0d_38%,transparent_72%)]"
      />
      <div className="wrap flex min-h-[44rem] flex-col items-start pt-20 pb-12 md:min-h-[46rem] md:pt-28 md:pb-16">
        <h2
          id="enterprise-name"
          className="type-part text-brand flex items-center gap-3"
        >
          <BrandMark size={34} />
          Palaloe Enterprise
        </h2>
        <p className="type-hero mt-8 max-w-[9ch] md:mt-10 md:text-[clamp(4.5rem,8.6vw,8rem)]!">
          For shops the size of a city.
        </p>
        <p className="border-brand/70 text-brand mt-10 inline-flex h-12 items-center rounded-full border bg-[#0b0b0d]/80 px-6 text-base font-semibold backdrop-blur-sm md:mt-12">
          Coming soon
        </p>
      </div>
    </section>
  );
}
