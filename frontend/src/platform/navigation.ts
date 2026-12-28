/** Thrown by redirect() and notFound(); the engine catches them. Catch blocks around them must let them through. */
export class Redirect extends Error {
  constructor(public to: string) { super(`Redirect to ${to}`); }
}
export class Missing extends Error {
  constructor() { super("Not found"); }
}

/** Leaves this page or action for another address. */
export function redirect(to: string): never {
  throw new Redirect(to);
}

export function notFound(): never {
  throw new Missing();
}
