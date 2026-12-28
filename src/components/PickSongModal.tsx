import { useState } from 'react';
import { useApp } from '../context/AppContext';
import { useToast } from '../context/ToastContext';
import { formatDateRu, formatSongKey, isServiceEnded, stripKeyMode } from '../domain/chords';
import { isServiceVisible, ownsService } from '../domain/roles';
import { Modal } from './Modal';

export function PickSongModal() {
  const { me, members, songs, services, pickSong, closePickSong, writeDoc } = useApp();
  const { showToast } = useToast();
  const [hints, setHints] = useState<Record<string, string>>({});

  if (!pickSong || !me) return null;
  const song = songs.find((x) => x.id === pickSong.songId);
  if (!song) return null;

  const myUpcoming = services.filter(
    (s) => !isServiceEnded(s) && isServiceVisible(me, s) && ownsService(me, s, members),
  );
  const available = myUpcoming
    .filter((s) => !(s.songs || []).some((z) => z.id === pickSong.songId))
    .sort((a, b) => (b.created || 0) - (a.created || 0));

  const addToService = async (serviceId: string) => {
    const svc = services.find((z) => z.id === serviceId);
    if (!svc) return;
    if (isServiceEnded(svc) && me.role !== 'admin') return;
    if (!ownsService(me, svc, members)) return;

    if ((svc.songs || []).some((z) => z.id === song.id)) {
      setHints((h) => ({ ...h, [serviceId]: 'Эта песня уже добавлена в это служение' }));
      return;
    }

    const nextSongs = [
      ...(svc.songs || []),
      { id: song.id, title: song.title, key: stripKeyMode(pickSong.key || song.key) },
    ];
    await writeDoc('update', 'services', svc.id, {
      songs: nextSongs,
      edited: { at: Date.now(), by: me.id },
    });
    showToast('Песня добавлена');
  };

  return (
    <Modal onClose={closePickSong} align="center">
      <h2 style={{ fontSize: 18 }}>Добавить в список</h2>
      <div className="m" style={{ marginBottom: 8 }}>
        {song.title}
        {pickSong.key ? ` — ${formatSongKey(pickSong.key, song.mode)}` : ''}
      </div>
      {available.length ? (
        available.map((s) => (
          <div
            key={s.id}
            className="card row"
            style={{ justifyContent: 'space-between' }}
          >
            <span>
              {formatDateRu(s.date)} · {s.title}
            </span>
            <button
              type="button"
              data-x="svc_pick"
              data-sid={s.id}
              onClick={() => void addToService(s.id)}
            >
              Добавить
            </button>
            {hints[s.id] && (
              <div className="m hn" style={{ width: '100%' }}>
                {hints[s.id]}
              </div>
            )}
          </div>
        ))
      ) : (
        <p className="m">
          {myUpcoming.length
            ? 'Эта песня уже добавлена во все ваши служения.'
            : 'Служений пока нет. Создайте служение в «Календаре служений».'}
        </p>
      )}
      <div className="row" style={{ marginTop: 12 }}>
        <button type="button" data-x="close" onClick={closePickSong}>
          Закрыть
        </button>
      </div>
    </Modal>
  );
}
