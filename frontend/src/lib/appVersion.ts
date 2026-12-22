let current: string | null = null;

export const appVersion = () => current;
/** Only the first answer counts: it is the version this page was loaded with. */
export const noteAppVersion = (version: string) => {
  current ??= version;
};
