// Branches popup: Recent and Tags sections, and Checkout Tag or Revision… (GitCheckoutFromInputAction) in the popup and the Git menu.
import type { App } from '../../public/core.ts';

export function install(app: App) {
  app.branchPopupRefs = () => app.api('branchPopupRefs');
  // With a ref (a tag row's Checkout) it checks out directly; without one it asks.
  app.checkoutRevision = async (ref) => {
    if (ref === undefined) {
      const v = await app.dialog<{ ref: string }>({ title: 'Checkout Tag or Revision', fields: [{ name: 'ref', type: 'text', label: 'Tag or revision:', value: '' }], ok: 'Checkout' });
      if (!v) return;
      ref = v.ref.trim();
    }
    try { await app.api('branchPopupCheckout', { ref }); } finally { await app.refresh(); }
  };
  app.contribute('main', [{ label: 'Checkout Tag or Revision…', run: () => app.checkoutRevision!() }], { anchor: 'after', relativeTo: 'New Branch…' }); // set just above
}
