import { describe, expect, it } from 'vitest';
import {
  alertSignals,
  contactMessage,
  reasonText,
  type ReviewRow,
  whatsappUrl,
} from '../lib/coach/weekReview';

describe('Monday review texts', () => {
  it('counts the missed check-ins and leaves what is only told out of the alerts', () => {
    expect(reasonText({ reason: 'CHECKIN_MISSING', level: 'AMBER', value: 1 })).toBe(
      'Falta un seguimiento',
    );
    const missed = { reason: 'CHECKIN_MISSING', level: 'AMBER', value: 2 } as const;
    expect(reasonText(missed)).toBe('2 semanas sin seguimiento');
    const flat = { reason: 'WEIGHT_FLAT', level: 'GREEN', value: -1 } as const;
    expect(alertSignals({ signals: [missed, flat] } as unknown as ReviewRow)).toEqual([missed]);
    expect(alertSignals(undefined)).toEqual([]);
  });

  it('says why a row is where it is', () => {
    expect(reasonText({ reason: 'NOT_LOGGING', level: 'RED', value: 9 })).toBe(
      '9 días sin registrar nada',
    );
    expect(reasonText({ reason: 'FEW_WORKOUTS', level: 'RED', value: 3 })).toBe(
      'Ningún entreno de 3',
    );
    expect(reasonText({ reason: 'FEW_WORKOUTS', level: 'AMBER', value: 1 })).toBe(
      'Le falta 1 entreno',
    );
    expect(reasonText({ reason: 'KCAL_OFF', level: 'RED', value: -36 })).toBe(
      'Come un 36 % de menos',
    );
    expect(reasonText({ reason: 'WEIGHT_UP', level: 'RED', value: 12 })).toBe(
      'Se aleja del objetivo (+1,2 %)',
    );
  });

  it('starts the message from the main reason, and congratulates when there is none', () => {
    expect(contactMessage('Ana', { reason: 'NOT_LOGGING', level: 'RED', value: 9 })).toContain(
      'llevas 9 días sin apuntar',
    );
    expect(contactMessage('Ana', undefined)).toBe('Hola Ana, buena semana la pasada. ¡Sigue así!');
    // Without alerts because there is nothing to judge: no congratulations.
    expect(contactMessage('Ana', undefined, false)).toBe('Hola Ana, ¿cómo vas?');
  });

  it('opens WhatsApp with the number, adding +34 to a bare Spanish one', () => {
    expect(whatsappUrl('+44 7700 900123', 'Hola')).toBe('https://wa.me/447700900123?text=Hola');
    expect(whatsappUrl('600 11 22 33', 'Hola qué tal')).toBe(
      'https://wa.me/34600112233?text=Hola%20qu%C3%A9%20tal',
    );
    expect(whatsappUrl(null, 'Hola')).toBe('https://wa.me/?text=Hola');
  });
});
