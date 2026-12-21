/**
 * El logo de arranque. Es el mismo marcado que app.html trae escrito (scripts/prerender-landing.mjs):
 * se ve antes de que llegue el JS y React lo sustituye sin que se note. Sin animación de entrada, para
 * que pasar de una espera a la siguiente (sesión, permisos, pantalla) no lo haga parpadear.
 */
export const PageLoader = () => (
  <div className="page-loader">
    <span className="app-wordmark">
      Ascension<span className="app-wordmark-dot">.</span>
    </span>
  </div>
);
