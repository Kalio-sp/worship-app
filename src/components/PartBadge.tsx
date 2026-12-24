import { useApp } from '../context/AppContext';
import { isServiceEnded } from '../domain/chords';
import { isParticipant } from '../domain/roles';
import type { Service } from '../types/models';

export function PartBadge({ service }: { service: Service }) {
  const { me, showNotice } = useApp();
  if (!isParticipant(me, service)) return null;
  const ended = isServiceEnded(service);

  return (
    <button
      type="button"
      className={`pbadge${ended ? ' ok' : ''}`}
      data-a="pb"
      data-v={service.id}
      aria-label={ended ? 'Спасибо за служение' : 'Вы участвуете в служении'}
      onClick={(e) => {
        e.stopPropagation();
        showNotice({
          title: ended
            ? 'Спасибо за прекрасное служение!'
            : 'Вы принимаете участие в этом служении!',
          buttonLabel: 'Понятно',
        });
      }}
    >
      {ended ? <i className="ico ico-check" /> : '!'}
    </button>
  );
}
