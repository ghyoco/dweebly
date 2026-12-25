import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && !/\.[a-zA-Z0-9]+$/.test(specifier)) {
      const candidate = `${specifier}.ts`;
      const resolvedUrl = new URL(candidate, context.parentURL);
      if (existsSync(fileURLToPath(resolvedUrl))) {
        return nextResolve(candidate, context);
      }
    }
    return nextResolve(specifier, context);
  },
});
