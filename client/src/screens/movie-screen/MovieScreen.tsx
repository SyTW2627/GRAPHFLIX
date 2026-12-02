import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Heart, Star } from "lucide-react";
import UserHeader from "../../components/UserHeader/UserHeader";
import { getStoreUSer } from "../../services/auth.service";
import { getMovieById, type MovieDetail } from "../../services/movie.service";
import "./MovieScreen.css";
import { getFavorites, addFavorite, removeFavorite, type Favorite } from "../../services/favorite.service";
import { SessionExpiredError } from "../../services/graph.service";

// TMDB sirve la misma portada en más resolución cambiando el tamaño en la URL
const bigPoster = (url: string) => url.replace("/w342/", "/w500/");

function MovieScreen() {
  const { id_obra } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const [movie, setMovie] = useState<MovieDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [fav, setFav] = useState(false);
  const [favBusy, setFavBusy] = useState(false);

  useEffect(() => {
    if (!getStoreUSer()) {
      navigate("/login", { replace: true });
      return;
    }

    const id = Number(id_obra);
    if (!Number.isInteger(id) || id <= 0) {
      setMovie(null);
      setError("Película no válida");
      setLoading(false);
      return;
    }

    window.scrollTo({ top: 0 });
    const controller = new AbortController();
    setMovie(null);
    setError("");
    setLoading(true);

    getMovieById(id, controller.signal)
      .then(setMovie)
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Error al cargar la película");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [id_obra, navigate]);

  useEffect(() => {
    const user = getStoreUSer();
    const id = Number(id_obra);
    if (!user || !Number.isInteger(id) || id <= 0) return;

    let cancelled = false;
    setFav(false);

    getFavorites(user.id_usuario)
      .then((favs: Favorite[]) => {
        if (!cancelled) setFav(favs.some((f) => f.id_obra === id));
      })
      .catch((err ) => {
        if (err instanceof SessionExpiredError) navigate("/login", { replace: true });
      });

    return () => {
      cancelled = true;
    };
  }, [id_obra, navigate]);

  const toggleFavorite = async () => {
    const user = getStoreUSer();
    const id = Number(id_obra);
    if (!user || favBusy) return;

    const next = !fav;
    setFav(next); // actualización optimista
    setFavBusy(true);

    try {
      if (next) await addFavorite(id);
      else await removeFavorite(user.id_usuario, id);
    } catch (err) {
      setFav(!next); // revierte si falla
      if (err instanceof SessionExpiredError) navigate("/login", { replace: true });
    } finally {
      setFavBusy(false);
    }
  };

  // si hay historial vuelve atrás (grafo con su estado); si no, va al grafo
  const handleBack = () => {
    if (location.key !== "default") navigate(-1);
    else navigate("/grafo");
  };

  return (
    <div className="movie-screen">
      <UserHeader />

      <main className="movie-main">
        <button className="movie-back" onClick={handleBack}>
          <ArrowLeft size={18} />
          Volver al grafo
        </button>

        {loading && <p className="movie-message">Cargando película…</p>}
        {!loading && error && <p className="movie-message movie-message--error">{error}</p>}

        {!loading && !error && movie && (
          <>
            <header className="movie-hero">
              <h1 className="movie-title">{movie.titulo}</h1>

              <div className="movie-hero-side">
                {movie.rating ? (
                  <div className="movie-score" aria-label={`Valoración ${movie.rating.toFixed(1)} sobre 10`}>
                    <Star size={30} fill="currentColor" />
                    <span className="movie-score-value">
                      {movie.rating.toFixed(1)}
                      <small>/10</small>
                    </span>
                  </div>
                ) : null}

                <button
                  className={`movie-fav ${fav ? "movie-fav--active" : ""}`}
                  onClick={toggleFavorite}
                  disabled={favBusy}
                  aria-pressed={fav}
                  aria-label={fav ? "Quitar de favoritas" : "Añadir a favoritas"}
                  data-tooltip={fav ? "Quitar de favoritas" : "Añadir a favoritas"}
                >
                  <Heart size={28} fill={fav ? "currentColor" : "none"} />
                </button>
              </div>
            </header>

            <div className="movie-layout">
              <div className="movie-poster-wrap">
                {movie.imagen_url ? (
                  <img
                    className="movie-poster"
                    src={bigPoster(movie.imagen_url)}
                    alt={`Póster de ${movie.titulo}`}
                    onError={(e) => {
                      if (movie.imagen_url && e.currentTarget.src !== movie.imagen_url) {
                        e.currentTarget.src = movie.imagen_url;
                      }
                    }}
                  />
                ) : (
                  <div className="movie-poster movie-poster--empty">{movie.titulo}</div>
                )}
              </div>

              <div className="movie-details-column">
                <section className="movie-card">
                  <h2 className="movie-card-title">Sinopsis</h2>
                  <p className="movie-synopsis">
                    {movie.descripcion ?? "Sin sinopsis disponible."}
                  </p>
                </section>

                <section className="movie-card">
                  <h2 className="movie-card-title">Temas</h2>
                  {movie.generos.length > 0 ? (
                    <ul className="movie-chips">
                      {movie.generos.map((g) => (
                        <li key={g} className="movie-chip">{g}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="movie-empty">No hay temas registrados.</p>
                  )}
                </section>

                <section className="movie-card">
                  <h2 className="movie-card-title">Cast</h2>
                  {movie.reparto.length > 0 ? (
                    <ul className="movie-chips">
                      {movie.reparto.map((a) => (
                        <li key={a} className="movie-chip movie-chip--soft">{a}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="movie-empty">No hay reparto registrado.</p>
                  )}
                </section>

                <section className="movie-card">
                  <h2 className="movie-card-title">Detalles</h2>
                  <dl className="movie-details">
                    <dt>Año</dt>
                    <dd>{movie.ano_publicacion ?? "—"}</dd>

                    <dt>{movie.directores.length > 1 ? "Directores" : "Director"}</dt>
                    <dd>{movie.directores.length > 0 ? movie.directores.join(", ") : "—"}</dd>

                    {movie.sagas.length > 0 && (
                      <>
                        <dt>Saga</dt>
                        <dd>{movie.sagas.join(", ")}</dd>
                      </>
                    )}
                  </dl>
                </section>

                {movie.peliculas_similares.length > 0 && (
                  <section className="movie-card">
                    <h2 className="movie-card-title">Películas relacionadas</h2>
                    <ul className="movie-related-list">
                      {movie.peliculas_similares.map((p) => {
                        const pct = Math.round(p.puntuacion * 100);
                        return (
                          <li key={p.id_obra}>
                            <Link to={`/pelicula/${p.id_obra}`} className="movie-related-item">
                              {p.imagen_url ? (
                                <img
                                  className="movie-related-poster"
                                  src={p.imagen_url}
                                  alt={`Póster de ${p.titulo}`}
                                  loading="lazy"
                                />
                              ) : (
                                <div className="movie-related-poster movie-related-poster--empty" />
                              )}
                              <span className="movie-related-name">
                                {p.titulo}
                                {p.ano_publicacion && <small> ({p.ano_publicacion})</small>}
                              </span>
                              <span className="movie-related-pct">{pct}%</span>
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                )}
                
                {movie.peliculas_saga.length > 0 && (
                  <section className="movie-card">
                    <h2 className="movie-card-title">
                      {movie.sagas.length === 1 ? `Más de ${movie.sagas[0]}` : "Más de la saga"}
                    </h2>
                    <ul className="movie-saga-list">
                      {movie.peliculas_saga.map((p) => (
                        <li key={p.id_obra}>
                          <Link to={`/pelicula/${p.id_obra}`} className="movie-saga-item">
                            {p.imagen_url ? (
                              <img
                                className="movie-saga-poster"
                                src={p.imagen_url}
                                alt={`Póster de ${p.titulo}`}
                                loading="lazy"
                              />
                            ) : (
                              <div className="movie-saga-poster movie-saga-poster--empty">{p.titulo}</div>
                            )}
                            <span className="movie-saga-name">{p.titulo}</span>
                            {p.ano_publicacion && <span className="movie-saga-year">{p.ano_publicacion}</span>}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

export default MovieScreen;