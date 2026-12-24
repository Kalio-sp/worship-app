import { useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { canManageServices, isManager } from '../domain/roles';

export function Header() {
  const { me, setOpenFolder } = useApp();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  if (!me) return null;

  const isSongsRoute = pathname === '/songs' || pathname.startsWith('/songs/');
  const isSongDetailOrEdit =
    pathname.startsWith('/songs/') && pathname !== '/songs';
  const showBackHome = pathname !== '/' && !isSongDetailOrEdit;

  return (
    <>
      <header>
        <div
          className="row"
          style={{ cursor: 'pointer', flexWrap: 'nowrap' }}
          data-a="go"
          data-v="home"
          onClick={() => navigate('/')}
        >
          <span className="logo">
            <i className="ico ico-note" />
          </span>
          <div>
            <h1>Прославление</h1>
            <div className="m">Вы вошли как «{me.name || me.email}»</div>
          </div>
        </div>
        <nav>
          <button
            type="button"
            className={isSongsRoute ? 'on' : ''}
            data-a="go"
            data-v="songs"
            onClick={() => {
              setOpenFolder(null);
              navigate('/songs');
            }}
          >
            Песни
          </button>
          {canManageServices(me) && (
            <button
              type="button"
              className={pathname === '/services' ? 'on' : ''}
              data-a="go"
              data-v="svc"
              onClick={() => navigate('/services')}
            >
              Календарь служений
            </button>
          )}
          {isManager(me) && (
            <button
              type="button"
              className={pathname === '/users' ? 'on' : ''}
              data-a="go"
              data-v="users"
              onClick={() => navigate('/users')}
            >
              Список пользователей
            </button>
          )}
          <button
            type="button"
            className={`gear${pathname === '/profile' ? ' on' : ''}`}
            data-a="go"
            data-v="profile"
            title="Личный кабинет"
            aria-label="Личный кабинет"
            onClick={() => navigate('/profile')}
          >
            <i className="ico ico-gear" />
          </button>
        </nav>
      </header>
      {showBackHome && (
        <button
          type="button"
          className="back"
          data-a="go"
          data-v="home"
          onClick={() => navigate('/')}
        >
          <i className="ico ico-arrow-left" /> Вернуться на Главную
        </button>
      )}
    </>
  );
}
