// With a session on this device the prerendered landing stays hidden: the app opens straight away.
try {
  if (localStorage.getItem('ascension_cached_user')) {
    document.documentElement.classList.add('has-session');
  }
} catch {
  // Storage blocked: the landing shows until the app takes over.
}
