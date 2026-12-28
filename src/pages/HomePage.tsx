import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { PartBadge } from '../components/PartBadge';
import { useApp } from '../context/AppContext';
import { formatDateRu, formatSongKey, getUpcomingServices, isServiceNew, stripKeyMode } from '../domain/chords';
import type { UserRef } from '../types/models';

function FieldBox({
  label,
  headerRight,
  children,
}: {
  label: string;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="fr" style={{ margin: '8px 0 0', padding: '8px 12px' }}>
      {headerRight ? (
        <div className="fr-head">
          <div className="detail-title">{label}</div>
          {headerRight}
        </div>
      ) : (
        <div className="detail-title">{label}</div>
      )}
      <div>{children}</div>
    </div>
  );
}

function PeopleLines({ list }: { list: UserRef[] | undefined }) {
  if (!list || !list.length) return <>—</>;
  return (
    <>
      {list.map((p, idx) => (
        <React.Fragment key={`${p.id}-${idx}`}>
          {idx > 0 && <br />}
          {p.name}
        </React.Fragment>
      ))}
    </>
  );
}

export function HomePage() {
  const { me, services, songs, markServiceSeen } = useApp();
  const location = useLocation();
  const requestedOpenId = (location.state as { openServiceId?: string } | null)?.openServiceId;
  const [openId, setOpenId] = useState<string | null | undefined>(() => requestedOpenId);

  useEffect(() => {
    if (requestedOpenId) {
      setOpenId(requestedOpenId);
    }
  }, [requestedOpenId]);

  const upcoming = getUpcomingServices(me, services);
  const effectiveOpenId = openId === undefined ? (upcoming[0]?.id ?? null) : openId;

  return (
    <div>
      <h2 style={{ marginBottom: 6 }}>Служения на ближайшие 2 недели</h2>
      {!upcoming.length ? (
        <p className="m">На ближайшие 14 дней служений нет.</p>
      ) : (
        upcoming.map((s) => {
          const isOpen = s.id === effectiveOpenId;
          const isNew = isServiceNew(me, s);
          return (
            <React.Fragment key={s.id}>
              {isNew && (
                <div className="svflag" data-sid={s.id}>
                  <button
                    type="button"
                    className="flagb"
                    data-a="seen"
                    data-v={s.id}
                    onClick={() => markServiceSeen(s.id)}
                  >
                    в служении есть изменения
                  </button>
                </div>
              )}
              <div className={`acc${isOpen ? ' open' : ''}`}>
                <div
                  className="acc-h"
                  data-a="accd"
                  data-v={s.id}
                  onClick={() => {
                    setOpenId(isOpen ? null : s.id);
                    markServiceSeen(s.id);
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 19 }}>{s.title}</div>
                    <div className="acc-host">{s.host ? s.host.name : '—'}</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <PartBadge service={s} />
                    <div className="acc-d">
                      {formatDateRu(s.date)}
                      {s.time ? ` · ${s.time}` : ''}
                    </div>
                  </div>
                </div>
                <div className="acc-b">
                  <div className="acc-i">
                    <div>
                      <FieldBox label="Певцы / левиты">
                        <PeopleLines list={s.singers} />
                      </FieldBox>
                      <FieldBox label="Музыканты">
                        <PeopleLines list={s.musicians} />
                      </FieldBox>
                      {(s.extra || []).map((ex, i) => (
                        <FieldBox key={`${ex.role}-${i}`} label={ex.role}>
                          <PeopleLines list={ex.people} />
                        </FieldBox>
                      ))}
                      <FieldBox
                        label="Песни"
                        headerRight={
                          s.songs && s.songs.length > 0 ? (
                            <Link
                              to={`/services/${s.id}/songs`}
                              className="svc-list-btn"
                              data-a="svcsongs"
                              data-v={s.id}
                            >
                              <span className="svc-list-txt">Перейти к списку</span>
                              <i className="ico ico-arrow-right" />
                            </Link>
                          ) : undefined
                        }
                      >
                        {s.songs && s.songs.length ? (
                          <ol className="svc-songs">
                            {s.songs.map((z, i) => {
                              const fullSong = songs.find((x) => x.id === z.id);
                              const baseKey = stripKeyMode(z.key);
                              const displayKey = formatSongKey(baseKey, fullSong?.mode);
                              return (
                                <li key={`${z.id}-${i}`}>
                                  <span>{i + 1}. </span>
                                  <Link
                                    to={`/songs/${z.id}`}
                                    state={{
                                      ...(baseKey ? { initialKey: baseKey } : {}),
                                      fromHomeServiceId: s.id,
                                    }}
                                    className="svc-song-link"
                                  >
                                    {z.title}
                                  </Link>
                                  {displayKey ? ` — ${displayKey}` : ''}
                                </li>
                              );
                            })}
                          </ol>
                        ) : (
                          '—'
                        )}
                      </FieldBox>
                      <FieldBox label="Комментарии">
                        <div className="pre-comment">{s.comment || '—'}</div>
                      </FieldBox>
                    </div>
                  </div>
                </div>
              </div>
            </React.Fragment>
          );
        })
      )}
    </div>
  );
}
