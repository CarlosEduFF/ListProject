import { useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { api } from './api.ts';
import { Avatar } from './components/Avatar.tsx';
import { Icon } from './components/Icons.tsx';
import { Menu } from './components/Menu.tsx';
import { Account } from './pages/Account.tsx';
import { Auth } from './pages/Auth.tsx';
import { Home } from './pages/Home.tsx';
import { List } from './pages/List.tsx';
import { Shared } from './pages/Shared.tsx';
import type { User } from './types.ts';

export function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    api<User | null>('GET', '/me').then(setUser).catch(() => setUser(null));
  }, []);

  // o plano grátis hiberna: a primeira resposta pode demorar
  if (user === undefined) return <p className="waking">Abrindo a estante...</p>;

  function signedIn(u: User) {
    setUser(u);
    const back = (location.state as { back?: string } | null)?.back;
    if (back) navigate(back);
  }

  const logout = () => api('POST', '/auth/logout').then(() => { setUser(null); navigate('/'); });

  return (
    <>
      <header className="bar">
        <Link to="/" className="brand">
          <span className="logo" aria-hidden="true"><i /><i /><i /></span>Estante
        </Link>
        {user && (
          <Menu label="Sua conta" className="account-button" button={<Avatar name={user.name} />}>
            <p><strong>{user.name}</strong><small>{user.email}</small></p>
            <Link to="/conta"><Icon name="user" />Minha conta</Link>
            <button onClick={logout}><Icon name="logout" />Sair</button>
          </Menu>
        )}
      </header>
      <Routes>
        <Route path="/" element={user ? <Home /> : <Auth onUser={signedIn} />} />
        <Route path="/conta" element={user ? <Account user={user} onUser={setUser} onLogout={logout} /> : <Navigate to="/" />} />
        <Route path="/listas/:id" element={user ? <List /> : <Navigate to="/" />} />
        <Route path="/c/:token" element={<Shared user={user} />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
    </>
  );
}
