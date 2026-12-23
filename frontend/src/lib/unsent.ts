let unsent = 0;
const warn = (event: BeforeUnloadEvent) => {
  event.preventDefault();
  event.returnValue = '';
};

/** For what shows as done before the server has it and is not kept on the device: closing asks first. */
export async function unsentUntil<T>(request: Promise<T>): Promise<T> {
  if (unsent++ === 0) window.addEventListener('beforeunload', warn);
  try {
    return await request;
  } finally {
    if (--unsent === 0) window.removeEventListener('beforeunload', warn);
  }
}
