import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { formatDateRu, formatSongKey, stripKeyMode } from '../domain/chords';
import { isServiceVisible } from '../domain/roles';

export function ServiceSongsPage() {
  const { serviceId } = useParams<{ serviceId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { me, services, songs } = useApp();

  const service = services.find((s) => s.id === serviceId);
  if (!service || !isServiceVisible(me, service)) {
    return <Navigate to="/" replace />;
  }

  const lastSongId = (location.state as { highlightId?: string } | null)?.highlightId;

  const serviceSongs = (service.songs || [])
    .map((item) => {
      const fullSong = songs.find((x) => x.id === item.id);
      return fullSong ? { item, fullSong } : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  return (
    <div>
      <h2 className="pg">
        {service.title}{' '}
        <span className="cnt">{serviceSongs.length}</span>
      </h2>
      <div className="m" style={{ marginTop: 4, marginBottom: 14 }}>
        {formatDateRu(service.date)}
        {service.time ? ` · ${service.time}` : ''}
        {service.host ? ` · ${service.host.name}` : ''}
      </div>

      <div id="res">
        {!serviceSongs.length ? (
          <p className="m">В этом служении песен пока нет.</p>
        ) : (
          <div className="fl">
            {serviceSongs.map(({ item, fullSong }, idx) => {
              const baseKey = stripKeyMode(item.key || fullSong.key);
              const displayKey = formatSongKey(baseKey, fullSong.mode);
              const displayBpm = fullSong.bpm || '';
              return (
                <div
                  key={`${item.id}-${idx}`}
                  className={`l${item.id === lastSongId ? ' hl' : ''}`}
                  data-a="open"
                  data-v={item.id}
                  onClick={() =>
                    navigate(`/songs/${item.id}`, {
                      state: {
                        ...(baseKey ? { initialKey: baseKey } : {}),
                        fromServiceListId: service.id,
                        fromServiceSongIdx: idx,
                      },
                    })
                  }
                >
                  <span>
                    {idx + 1}. {fullSong.title || item.title}
                  </span>
                  <small className="song-meta">
                    {displayKey}
                    {displayBpm ? ` · ${displayBpm}` : ''}
                  </small>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
