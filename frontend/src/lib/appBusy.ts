/** What was in each field when the person entered it, to know whether they have written since. */
const before = new WeakMap<Element, string>();
let touched = new Set<HTMLInputElement | HTMLTextAreaElement>();

const isTextField = (
  target: EventTarget | null,
): target is HTMLInputElement | HTMLTextAreaElement =>
  target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement;

export function watchTypedForms(doc: Document = document): void {
  doc.addEventListener('focusin', ({ target }) => {
    if (isTextField(target) && !before.has(target)) before.set(target, target.value);
  });
  doc.addEventListener('input', ({ target }) => {
    if (isTextField(target)) touched.add(target);
  });
}

function hasTypedForm(): boolean {
  touched = new Set([...touched].filter((field) => field.isConnected));
  return [...touched].some((field) => field.value !== (before.get(field) ?? ''));
}

/** Reloading now would lose something: a session in progress, an open dialog or a half-written form. */
export async function isAppBusy(): Promise<boolean> {
  if (document.querySelector('[role="dialog"], [role="alertdialog"]') || hasTypedForm())
    return true;
  const { useWorkoutStore } = await import('./workout/store');
  return useWorkoutStore.getState().active != null;
}
