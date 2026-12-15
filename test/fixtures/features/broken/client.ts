// Fixture feature whose install throws: the app must name it and load the rest.
export function install() {
  throw new Error('boom');
}
