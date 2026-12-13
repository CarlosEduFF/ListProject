import { useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { api } from './api.ts';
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

  if (user === undefined) return null;

  function signedIn(u: User) {
    setUser(u);
    const back = (location.state as { back?: string } | null)?.back;
    if (back) navigate(back);
  }

  const logout = () => api('POST', '/auth/logout').then(() => { setUser(null); navigate('/'); });

  return (
    <>
      <header className="bar">
        <Link to="/" className="brand">Estante</Link>
        {user && <><span>{user.name}</span><button className="link" onClick={logout}>Sair</button></>}
      </header>
      <Routes>
        <Route path="/" element={user ? <Home /> : <Auth onUser={signedIn} />} />
        <Route path="/listas/:id" element={user ? <List /> : <Navigate to="/" />} />
        <Route path="/c/:token" element={<Shared user={user} />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
    </>
  );
}
