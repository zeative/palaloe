/** One thing wrong with a request, tied to the field that caused it. */
export type TFieldError = { field: string; message: string };

/** Every JSON answer: the payload, a sentence for people, field problems. */
export type TResponse<T> = {
  content: T | null;
  message: string;
  errors: TFieldError[];
};

/** One page of a list. */
export type TPage<T> = {
  entries: T[];
  totalData: number;
  totalPage: number;
};
