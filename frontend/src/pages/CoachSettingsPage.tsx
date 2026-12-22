import { useShowsTraining } from '@/lib/coach/terms';
import { ArrowRight } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { ProfessionalSettingsEditor } from '../components/coach/ProfessionalSettingsEditor';
import { CheckinTemplateEditor } from '../components/coach/CheckinTemplateEditor';
import { PushToggle } from '../components/coach/PushToggle';
import { CoachPageHeader, CoachWorkspace } from '../components/coach/CoachWorkspace';
import '../styles/coach-athlete.css';
import { who } from '@/lib/coach/who';
import { EdgeTabs } from '../components/coach/EdgeTabs';
import { CoachExercisesSettings } from '../components/coach/CoachExercisesSettings';

const TABS = [
  ['perfil', 'Perfil'],
  ['incorporaciones', 'Incorporaciones'],
  ['pautar', 'Forma de pautar'],
  ['ejercicios', 'Ejercicios'],
  ['seguimiento', 'Preguntas del seguimiento'],
  ['avisos', 'Avisos'],
  ['cuenta', 'Cuenta'],
] as const;

/** The coach's own settings, one part at a time like the settings of an athlete. */
export default function CoachSettingsPage() {
  const [params] = useSearchParams();
  const showsTraining = useShowsTraining();
  // How to write sets and loads is no business of a coach who only does nutrition.
  const tabs = TABS.filter(([id]) => (id !== 'pautar' && id !== 'ejercicios') || showsTraining);
  const tab = tabs.find(([id]) => id === params.get('apartado'))?.[0] ?? 'perfil';
  return (
    <CoachWorkspace>
      <CoachPageHeader
        title="Ajustes"
        description={`Cómo te presentas, cómo empiezan tus ${who.many} y cómo pautas.`}
      />
      <div className="athlete-manage">
        <EdgeTabs className="athlete-manage-tabs" label="Apartados de los ajustes">
          {tabs.map(([id, label]) => (
            <Link
              key={id}
              to={`?apartado=${id}`}
              replace
              aria-current={id === tab ? 'page' : undefined}
              ref={
                id === tab
                  ? (node) => node?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
                  : undefined
              }
            >
              {label}
            </Link>
          ))}
        </EdgeTabs>
        <div className="athlete-manage-panel">
          {(tab === 'perfil' || tab === 'incorporaciones' || tab === 'pautar') && (
            <ProfessionalSettingsEditor section={tab} />
          )}
          {tab === 'ejercicios' && <CoachExercisesSettings />}
          {tab === 'seguimiento' && <CheckinTemplateEditor />}
          {tab === 'avisos' && (
            <section className="card">
              <h2>Avisos de seguimiento</h2>
              <PushToggle
                text={`Recibe un aviso en este dispositivo cuando un ${who.one} envíe su seguimiento.`}
                unsupportedText="Este navegador no admite avisos. Puedes consultar los nuevos seguimientos en Seguimientos."
              />
            </section>
          )}
          {tab === 'cuenta' && (
            <section className="card">
              <h2>Cuenta y aplicación</h2>
              <div className="coach-settings-links">
                <Link to="/settings?section=theme">
                  Apariencia <ArrowRight size={15} aria-hidden />
                </Link>
                <Link to="/settings?section=data">
                  Datos y cuenta <ArrowRight size={15} aria-hidden />
                </Link>
                <Link to="/entrenador/plan">
                  Suscripción a Ascension <ArrowRight size={15} aria-hidden />
                </Link>
                <Link to="/entrenador/guia">
                  Tour del entrenador <ArrowRight size={15} aria-hidden />
                </Link>
              </div>
            </section>
          )}
        </div>
      </div>
    </CoachWorkspace>
  );
}
