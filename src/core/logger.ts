const useColor = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
const paint = (code: number) => (s: string) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);

export const color = {
  bold: paint(1),
  dim: paint(2),
  red: paint(31),
  green: paint(32),
  yellow: paint(33),
  cyan: paint(36),
};

export interface Logger {
  info(msg: string): void;
  step(msg: string): void;
  success(msg: string): void;
  warn(msg: string): void;
  error(msg: string): void;
  debug(msg: string): void;
}

export function createLogger(opts: { verbose?: boolean } = {}): Logger {
  return {
    info: (m) => console.log(m),
    step: (m) => console.log(color.cyan('›') + ' ' + m),
    success: (m) => console.log(color.green('✔') + ' ' + m),
    warn: (m) => console.warn(color.yellow('!') + ' ' + m),
    error: (m) => console.error(color.red('✖') + ' ' + m),
    debug: (m) => {
      if (opts.verbose || process.env.DEBUG) console.log(color.dim(m));
    },
  };
}

/** A logger that prints nothing. Handy in tests. */
export const silentLogger: Logger = {
  info: () => {},
  step: () => {},
  success: () => {},
  warn: () => {},
  error: () => {},
  debug: () => {},
};
