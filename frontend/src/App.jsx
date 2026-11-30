import { Routes, Route } from 'react-router-dom';

export default function App() {
  return (
    <Routes>
      <Route
        path="/"
        element={<main><h1>Agquiz House of Music</h1></main>}
      />
    </Routes>
  );
}