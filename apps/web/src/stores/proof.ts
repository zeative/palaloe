import { create } from "zustand";

/**
 * "Is it still you?", asked over whatever is open when the API wants to know
 * (components/proof-dialog.tsx). Whoever asks waits for the answer.
 */
type TProof = {
  /** Set while it is asked. */
  answer: ((isThem: boolean) => void) | null;
};

export const useProof = create<TProof>(() => ({ answer: null }));

let asking: Promise<boolean> | null = null;

/** Resolves once they have confirmed it, or closed the question. */
export function confirmItsYou(): Promise<boolean> {
  // Two at once are one question.
  asking ??= new Promise<boolean>((resolve) =>
    useProof.setState({
      answer: (isThem) => {
        useProof.setState({ answer: null });
        asking = null;
        resolve(isThem);
      },
    }),
  );
  return asking;
}
