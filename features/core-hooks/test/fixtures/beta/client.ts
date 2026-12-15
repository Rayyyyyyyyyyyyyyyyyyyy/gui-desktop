// Provides a service alpha already provides, which must fail to install.
import type { App } from '../../../../../public/core.ts';

export function install(app: App) {
  app.provide('alpha.greet', () => 'again');
}
