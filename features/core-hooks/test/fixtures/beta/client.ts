// Provides a service alpha already provides, which must fail to install.
export function install(app) {
  app.provide('alpha.greet', () => 'again');
}
