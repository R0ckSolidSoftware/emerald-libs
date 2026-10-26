/** A `grind` subcommand: it takes the arguments after its name and answers an exit code. */
export type Command = {
  /** One line for `grind`'s usage. */
  readonly summary: string;
  readonly run: (args: readonly string[]) => Promise<number>;
};
