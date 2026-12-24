/**
 * Makes this browser one that cannot `round()`, for the file that imports it.
 *
 * To be imported FIRST: `position.ts` asks the question once, as it loads, so the
 * answer has to be in place before anything pulls it in.
 */
const supports = CSS.supports.bind(CSS) as (...args: string[]) => boolean;
CSS.supports = (...args: string[]): boolean =>
  !args.some((arg) => arg.includes("round(")) && supports(...args);
