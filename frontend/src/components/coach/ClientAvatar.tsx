import '../../styles/coach-avatar.css';
import { personName, type CoachPerson } from '../../lib/coach/api';
import { initialsOf, ProfilePhoto } from '../ProfilePhoto';

export function ClientAvatar({ client }: { client: CoachPerson }) {
  return (
    <span className="coach-client-avatar" aria-hidden="true">
      <ProfilePhoto src={client.picture}>{initialsOf(personName(client))}</ProfilePhoto>
    </span>
  );
}
