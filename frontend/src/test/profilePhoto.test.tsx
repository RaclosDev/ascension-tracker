import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { initialsOf, ProfilePhoto } from '../components/ProfilePhoto';

describe('ProfilePhoto', () => {
  it('shows the initials from the first paint, under the photo, and keeps them if it fails', () => {
    const { container } = render(<ProfilePhoto src="https://x.test/a.jpg">AG</ProfilePhoto>);
    expect(screen.getByText('AG')).toBeInTheDocument();
    const photo = container.querySelector('img')!;
    expect(photo).toHaveAttribute('referrerpolicy', 'no-referrer');
    fireEvent.error(photo);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('AG')).toBeInTheDocument();
  });

  it('leaves its place to the photo once it is there', () => {
    const { container } = render(<ProfilePhoto src="https://x.test/a.png">AG</ProfilePhoto>);
    fireEvent.load(container.querySelector('img')!);
    expect(screen.queryByText('AG')).toBeNull();
    expect(container.querySelector('img')).not.toBeNull();
  });

  it.each([null, undefined, ''])('stands on the initials when there is no photo (%s)', (src) => {
    const { container } = render(<ProfilePhoto src={src}>AG</ProfilePhoto>);
    expect(screen.getByText('AG')).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
  });

  it('asks again when the address changes after a failure', () => {
    const { container, rerender } = render(
      <ProfilePhoto src="https://x.test/a.jpg">A</ProfilePhoto>,
    );
    fireEvent.error(container.querySelector('img')!);
    rerender(<ProfilePhoto src="https://x.test/b.jpg">A</ProfilePhoto>);
    expect(container.querySelector('img')).toHaveAttribute('src', 'https://x.test/b.jpg');
  });

  it('takes the first letter of the first two names', () => {
    expect(initialsOf(' ana  garcía lópez ')).toBe('AG');
    expect(initialsOf('🏋️ zoe')).toBe('🏋Z');
  });
});
