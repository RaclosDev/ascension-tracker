import { confirmAction } from '../../lib/confirmation';
import {
  useProfessionalSettings,
  type ProfessionalSettings,
} from '../../lib/coach/professionalSettings';
import { useState } from 'react';
import { CoachSetupFields } from './CoachSetupFields';
import { emptySetup } from '../../lib/coach/setup';
import toast from 'react-hot-toast';
import { Copy, Link2, MailOpen, Share2, Trash2 } from 'lucide-react';
import { QueryErrorNotice } from '../QueryErrorNotice';
import { APP_MODULE_OPTIONS } from '../../lib/appModules';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import {
  PERMISSION_LABELS,
  apiErrorMessage,
  formatCoachDate,
  scopeDisabled,
  withScope,
  type CoachPermissions,
  type InvitationRequest,
  invitationUrl,
  useCoachInvitations,
  useCreateInvitation,
  useRenewInvitation,
  useRevokeInvitation,
} from '../../lib/coach/api';
import { Select } from '@/components/ui/select';
import { useClientTerm } from '@/lib/coach/terms';
import { who } from '@/lib/coach/who';
import { WEEKDAY_LABELS } from '@/lib/coach/weekdays';
import { isUnavailable } from '@/lib/workout/api';

export function InviteDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const term = useClientTerm();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Invitar {term.one}</DialogTitle>
          <DialogDescription>Un enlace por {who.one}. Caduca a los 7 días.</DialogDescription>
        </DialogHeader>
        <InvitationDefaults />
      </DialogContent>
    </Dialog>
  );
}

function InvitationDefaults() {
  const settings = useProfessionalSettings();
  if (!settings.isError && isUnavailable(settings))
    return <QueryErrorNotice retry={() => void settings.refetch()} pending />;
  if (settings.isPending)
    return (
      <p role="status" className="state-loading">
        Cargando valores de incorporación…
      </p>
    );
  if (settings.isError)
    return <QueryErrorNotice pending={settings.isFetching} retry={() => void settings.refetch()} />;
  return <InvitationForm defaults={settings.data} />;
}

/** A service needs its data: what is asked to share follows what was agreed. */
const asksFor = (services: ProfessionalSettings['services']): CoachPermissions => ({
  training: services.training,
  editTraining: services.training,
  nutrition: services.nutrition,
  editNutrition: services.nutrition,
  body: services.progress,
});
const setupFor = (services: ProfessionalSettings['services']) => ({
  ...emptySetup(),
  services: { ...services },
});

function InvitationForm({ defaults }: { defaults: ProfessionalSettings }) {
  const create = useCreateInvitation();
  const [link, setLink] = useState<string | null>(null);
  const [clientName, setClientName] = useState('');
  const [asks, setAsks] = useState(() => asksFor(defaults.services));
  const [fillIn, setFillIn] = useState(defaults.prefill);
  const [reviewDay, setReviewDay] = useState(defaults.review.day);
  const [profile, setProfile] = useState<ProfileForm>(EMPTY_PROFILE);
  const [setup, setSetup] = useState(() => setupFor(defaults.services));

  const createLink = (e: React.FormEvent) => {
    e.preventDefault();
    const request: InvitationRequest = {
      clientName: clientName.trim() || undefined,
      permissions: asks,
      profile: fillIn ? toProfile(profile) : undefined,
      setup,
      reviewDay,
    };
    create.mutate(request, {
      onSuccess: (created) => {
        setLink(invitationUrl(created.token));
        setClientName('');
        setProfile(EMPTY_PROFILE);
        setFillIn(defaults.prefill);
        setReviewDay(defaults.review.day);
        setSetup(setupFor(defaults.services));
        setAsks(asksFor(defaults.services));
      },
      onError: (err) => toast.error(apiErrorMessage(err, 'No se pudo crear la invitación')),
    });
  };

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success('Enlace copiado');
    } catch {
      toast.error('No se pudo copiar; cópialo a mano');
    }
  };

  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const share = async (value: string) => {
    try {
      await navigator.share({
        title: 'Invitación a Ascension',
        text: 'Te invito a Ascension para llevar tu seguimiento conmigo:',
        url: value,
      });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
      await copy(value);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {!link && (
        <form onSubmit={createLink} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1">
            <span className="form-label">Nombre del {who.one} (opcional)</span>
            <input
              className="form-input"
              maxLength={80}
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="Ej.: Ana López"
            />
          </label>
          <CoachSetupFields
            value={setup}
            onChange={(next) => {
              // A service needs its data: ticking one asks the athlete to share what it uses.
              const was = setup.services;
              const now = next.services;
              setAsks((asked) => ({
                ...asked,
                ...(now.training !== was.training && {
                  training: now.training,
                  editTraining: now.training,
                }),
                ...(now.nutrition !== was.nutrition && {
                  nutrition: now.nutrition,
                  editNutrition: now.nutrition,
                }),
                ...(now.progress !== was.progress && { body: now.progress }),
              }));
              setSetup(next);
            }}
            part="servicio"
            legend
          />
          {/* What a weight-loss coach agrees on day one, in sight instead of behind «Más opciones». */}
          {(setup.services.progress || setup.services.nutrition) && (
            <div className="grid grid-cols-2 gap-3">
              {setup.services.nutrition && (
                <label className="flex flex-col gap-1">
                  <span className="form-label">Kcal al día</span>
                  <input
                    className="form-input"
                    type="number"
                    inputMode="numeric"
                    min={800}
                    max={6000}
                    step={50}
                    placeholder="1800"
                    title="La primera pauta empezará con estas kcal (30 % proteína, 40 % hidratos, 30 % grasa)"
                    value={setup.kcalGoal ?? ''}
                    onChange={(e) =>
                      setSetup({
                        ...setup,
                        kcalGoal: e.target.value === '' ? null : Math.round(Number(e.target.value)),
                      })
                    }
                  />
                </label>
              )}
              {setup.services.progress && (
                <>
                  <label className="flex flex-col gap-1">
                    <span className="form-label">Peso objetivo (kg)</span>
                    <input
                      className="form-input"
                      type="number"
                      inputMode="decimal"
                      min={20}
                      max={400}
                      step={0.1}
                      value={setup.goalWeight ?? ''}
                      onChange={(e) =>
                        setSetup({
                          ...setup,
                          goalWeight: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="form-label">Pasos al día</span>
                    <input
                      className="form-input"
                      type="number"
                      inputMode="numeric"
                      min={1000}
                      max={50000}
                      step={500}
                      placeholder="8000"
                      value={setup.stepGoal ?? ''}
                      onChange={(e) =>
                        setSetup({
                          ...setup,
                          stepGoal:
                            e.target.value === '' ? null : Math.round(Number(e.target.value)),
                        })
                      }
                    />
                  </label>
                </>
              )}
            </div>
          )}
          <label className="flex flex-col gap-1">
            <span className="form-label">Día de seguimiento</span>
            <Select value={reviewDay} onChange={(e) => setReviewDay(Number(e.target.value))}>
              {WEEKDAY_LABELS.map((label, i) => (
                <option key={label} value={i + 1}>
                  {label}
                </option>
              ))}
            </Select>
          </label>
          <details
            className="invite-more"
            // Folded, the browser cannot point at a wrong box: it neither sends nor says anything.
            onInvalidCapture={(e) => {
              e.currentTarget.open = true;
            }}
          >
            <summary>Más opciones</summary>
            <p className="coach-description">
              Nada de esto es obligatorio: podrás rellenarlo después en los ajustes del {who.one}.
            </p>
            <CoachSetupFields value={setup} onChange={setSetup} part="objetivo" />
            <fieldset className="flex flex-col gap-2">
              <legend className="form-label mb-1">Qué le pides compartir</legend>
              {SCOPES.map((scope) => (
                <label key={scope} className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={asks[scope]}
                    disabled={scopeDisabled(asks, scope)}
                    onChange={(e) => setAsks((p) => withScope(p, scope, e.target.checked))}
                  />
                  {/* «Ver su nutrición», not «Nutrición»: the service above already has that name. */}
                  <span className="text-foreground">
                    {PERMISSION_LABELS[scope].title.startsWith('Pautar')
                      ? PERMISSION_LABELS[scope].title
                      : `Ver su ${PERMISSION_LABELS[scope].title.toLowerCase()}`}
                  </span>
                </label>
              ))}
              <span className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                Le llegará marcado; tu {who.one} decide al aceptar.
              </span>
            </fieldset>
            <fieldset className="flex flex-col gap-2">
              <legend className="form-label mb-1">¿Quién rellena sus datos?</legend>
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="radio"
                  name="invitation-fill"
                  checked={!fillIn}
                  onChange={() => setFillIn(false)}
                />
                <span className="text-foreground">Mi {who.one}, al registrarse</span>
              </label>
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="radio"
                  name="invitation-fill"
                  checked={fillIn}
                  onChange={() => setFillIn(true)}
                />
                <span className="text-foreground">
                  Yo ahora: solo tendrá que aceptar y registrarse
                </span>
              </label>
            </fieldset>
            {fillIn && <ProfileFields value={profile} onChange={setProfile} />}
          </details>
          <div>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={create.isPending || !Object.values(setup.services).some(Boolean)}
            >
              Crear enlace de invitación
            </button>
          </div>
        </form>
      )}

      {link && (
        <section className="flex flex-col gap-4">
          <div>
            <h3>Invitación preparada</h3>
            <p className="coach-description">
              Copia o comparte el enlace antes de cerrar (si lo pierdes, crea uno nuevo desde
              Invitaciones pendientes). Cuando el {who.one} lo acepte, aparecerá en tu cartera para
              revisar sus datos y preparar el primer plan.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              readOnly
              aria-label="Enlace de invitación"
              value={link}
              className="form-input flex-1 min-w-0"
              onFocus={(e) => e.currentTarget.select()}
            />
            <button type="button" className="btn btn-secondary" onClick={() => copy(link)}>
              <Copy size={16} aria-hidden /> Copiar
            </button>
            {canShare && (
              <button type="button" className="btn btn-primary" onClick={() => share(link)}>
                <Share2 size={16} aria-hidden /> Compartir
              </button>
            )}
          </div>
          <div>
            <button type="button" className="btn btn-secondary" onClick={() => setLink(null)}>
              Invitar a otro {who.one}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

export function PendingInvitations() {
  const invitations = useCoachInvitations(true);
  const revoke = useRevokeInvitation();
  const renew = useRenewInvitation();
  // The link just made for one invitation, shown under it until copied or closed.
  const [fresh, setFresh] = useState<{ id: string; url: string } | null>(null);
  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Enlace copiado');
    } catch {
      toast.error('No se pudo copiar; cópialo a mano');
    }
  };
  if (invitations.isError)
    return (
      <QueryErrorNotice retry={() => void invitations.refetch()} pending={invitations.isFetching} />
    );
  if (!invitations.data || invitations.data.length === 0) return null;

  return (
    // Folded by default: the table of athletes keeps the screen, and the count says what waits.
    <details className="coach-pending">
      <summary>
        <h2 id="coach-pending-title">
          Invitaciones pendientes <span>{invitations.data.length}</span>
        </h2>
      </summary>
      <ul>
        {invitations.data.map((inv) => (
          <li key={inv.id}>
            <span className="coach-pending-icon" aria-hidden="true">
              <MailOpen size={16} />
            </span>
            <strong>{inv.clientName ?? 'Sin nombre'}</strong>
            <span className="coach-pending-meta">
              Sin aceptar · {expiresIn(inv.expiresAt)}
              {inv.prefilled && ' · datos rellenados'}
            </span>
            <span className="coach-pending-actions">
              <button
                type="button"
                className="coach-pending-revoke"
                aria-label={`Nuevo enlace para ${inv.clientName ?? `el ${who.one} sin nombre`}`}
                title="El enlace solo se muestra al crearlo: si lo perdiste, crea uno nuevo (el anterior deja de funcionar)"
                disabled={renew.isPending}
                onClick={async () => {
                  if (
                    !(await confirmAction({
                      title: 'Nuevo enlace de invitación',
                      description: `El enlace anterior de ${inv.clientName ?? `este ${who.one}`} dejará de funcionar y tendrás uno nuevo, válido 7 días, con los mismos datos.`,
                      confirmLabel: 'Crear enlace nuevo',
                      destructive: false,
                    }))
                  )
                    return;
                  renew.mutate(inv.id, {
                    onSuccess: (created) => {
                      const url = invitationUrl(created.token);
                      // Shown to copy with a click: copying on its own fails once the dialog took the focus.
                      setFresh({ id: inv.id, url });
                    },
                    onError: (e) => toast.error(apiErrorMessage(e, 'No se pudo crear el enlace')),
                  });
                }}
              >
                <Link2 size={15} aria-hidden /> Nuevo enlace
              </button>
              <button
                type="button"
                className="coach-pending-revoke"
                aria-label={`Revocar la invitación de ${inv.clientName ?? `${who.one} sin nombre`}`}
                disabled={revoke.isPending}
                onClick={async () => {
                  if (
                    !(await confirmAction({
                      title: 'Revocar invitación',
                      description: `El enlace de ${inv.clientName ?? `este ${who.one}`} dejará de funcionar. Para invitarle de nuevo tendrás que crear otro.`,
                      confirmLabel: 'Revocar invitación',
                      destructive: true,
                    }))
                  )
                    return;
                  revoke.mutate(inv.id, {
                    onError: (e) => toast.error(apiErrorMessage(e, 'No se pudo revocar')),
                  });
                }}
              >
                <Trash2 size={15} aria-hidden /> Revocar
              </button>
            </span>
            {fresh?.id === inv.id && (
              <span className="coach-pending-link">
                <input
                  readOnly
                  className="form-input"
                  aria-label={`Enlace nuevo de ${inv.clientName ?? 'la invitación'}`}
                  value={fresh.url}
                  onFocus={(e) => e.currentTarget.select()}
                />
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => copyLink(fresh.url)}
                >
                  <Copy size={15} aria-hidden /> Copiar
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** "caduca en 6 días (7 dic 2026)": how long the link still works. */
function expiresIn(expiresAt: string) {
  // Calendar days, so a link that ends on the 7th reads the same all day long.
  const day = (date: Date) =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((day(new Date(expiresAt)) - day(new Date())) / 86_400_000);
  const when = days <= 0 ? 'caduca hoy' : days === 1 ? 'caduca mañana' : `caduca en ${days} días`;
  return `${when} (${formatCoachDate(expiresAt)})`;
}

const SCOPES = Object.keys(PERMISSION_LABELS) as (keyof CoachPermissions)[];

interface ProfileForm {
  sex: '' | 'M' | 'F';
  age: string;
  heightCm: string;
  startWeight: string;
  goalWeight: string;
  activityFactor: string;
  appModules: string;
}

const EMPTY_PROFILE: ProfileForm = {
  sex: '',
  age: '',
  heightCm: '',
  startWeight: '',
  goalWeight: '',
  activityFactor: '',
  appModules: 'FULL',
};

const num = (value: string) => {
  const n = Number(value.replace(',', '.'));
  return value.trim() !== '' && Number.isFinite(n) ? n : null;
};

const toProfile = (f: ProfileForm): InvitationRequest['profile'] => ({
  sex: f.sex || null,
  age: num(f.age),
  heightCm: num(f.heightCm),
  startWeight: num(f.startWeight),
  goalWeight: num(f.goalWeight),
  activityFactor: num(f.activityFactor),
  appModules: f.appModules || null,
});

const NUMBER_FIELDS = [
  { key: 'age', label: 'Edad', min: 10, max: 120, step: 1 },
  { key: 'heightCm', label: 'Altura (cm)', min: 50, max: 300, step: 1 },
  { key: 'startWeight', label: 'Peso (kg)', min: 1, max: 1000, step: 0.1 },
  { key: 'goalWeight', label: 'Peso objetivo (kg)', min: 1, max: 1000, step: 0.1 },
] as const;

function ProfileFields({
  value,
  onChange,
}: {
  value: ProfileForm;
  onChange: (f: ProfileForm) => void;
}) {
  const set = (key: keyof ProfileForm) => (e: { target: { value: string } }) =>
    onChange({ ...value, [key]: e.target.value });
  return (
    <div className="grid grid-cols-2 gap-3">
      <label className="flex flex-col gap-1">
        <span className="form-label">Sexo</span>
        <Select className="form-input" value={value.sex} onChange={set('sex')}>
          <option value="">—</option>
          <option value="M">Hombre</option>
          <option value="F">Mujer</option>
        </Select>
      </label>
      {NUMBER_FIELDS.map((f) => (
        <label key={f.key} className="flex flex-col gap-1">
          <span className="form-label">{f.label}</span>
          <input
            className="form-input"
            type="number"
            inputMode="decimal"
            min={f.min}
            max={f.max}
            step={f.step}
            value={value[f.key]}
            onChange={set(f.key)}
          />
        </label>
      ))}
      <label className="flex flex-col gap-1">
        <span className="form-label">Actividad</span>
        <Select
          className="form-input"
          value={value.activityFactor}
          onChange={set('activityFactor')}
        >
          <option value="">—</option>
          <option value="1.2">Sedentario</option>
          <option value="1.375">Ligero</option>
          <option value="1.55">Moderado</option>
          <option value="1.725">Alto</option>
          <option value="1.9">Muy alto</option>
        </Select>
      </label>
      <label className="flex flex-col gap-1 col-span-2">
        <span className="form-label">Qué usará en la app</span>
        <Select className="form-input" value={value.appModules} onChange={set('appModules')}>
          {APP_MODULE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      </label>
    </div>
  );
}
