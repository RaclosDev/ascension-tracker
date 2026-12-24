import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { ExerciseCardItem } from '@/components/workout/exercises/ExerciseCardItem';
import type { Exercise } from '@/lib/workout/types';

const exercise = {
  id: 'curl',
  name: 'Curl',
  muscle: 'biceps',
  equipment: 'mancuernas',
  custom: true,
} as Exercise;

function Row() {
  const [open, setOpen] = useState(false);
  const none = () => {};
  return (
    <ExerciseCardItem
      exercise={exercise}
      isMenuOpen={open}
      onToggleMenu={() => setOpen((was) => !was)}
      onSelect={none}
      onEdit={none}
      onRename={none}
      onAddVariant={none}
      onChangeGif={none}
      onMerge={none}
      onDelete={none}
    />
  );
}

afterEach(() => vi.restoreAllMocks());

// The window of the tests is 768 px high.
it.each([
  ['down with room under it', 200, false],
  ['up when the bar at the foot would cover it', 560, true],
  ['down again in a window too low for either', 100, false],
])('the menu of an exercise opens %s', (_, top, up) => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return this.getAttribute('role') === 'menu'
      ? new DOMRect(0, 0, 200, 220)
      : new DOMRect(0, top, 44, 44);
  });
  if (top === 100) vi.stubGlobal('innerHeight', 300);
  render(<Row />);
  fireEvent.click(screen.getByRole('button', { name: 'Opciones de Curl' }));
  expect(screen.getByRole('menu').hasAttribute('data-up')).toBe(up);
  vi.unstubAllGlobals();
});
