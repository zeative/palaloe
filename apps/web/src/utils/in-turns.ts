/** A few at a time, whatever becomes of each: how many it worked for, and why not. */
export async function inTurns<T>(
  items: readonly T[],
  work: (item: T) => Promise<unknown>,
  atOnce = 6,
): Promise<{ done: number; errors: unknown[] }> {
  const waiting = [...items];
  const errors: unknown[] = [];
  let done = 0;
  const next = async () => {
    for (
      let item = waiting.shift();
      item !== undefined;
      item = waiting.shift()
    ) {
      try {
        await work(item);
        done++;
      } catch (error) {
        errors.push(error);
      }
    }
  };
  await Promise.all(Array.from({ length: atOnce }, next));
  return { done, errors };
}
